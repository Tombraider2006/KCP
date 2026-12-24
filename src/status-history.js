/**
 * История статусов: запись смен состояния и график в окне «История».
 * Программа видит статусы, только пока запущена; время без неё остаётся на графике пустым.
 */
/* global printers, t, currentLang, analytics, getAnalyticsRange, getCustomRangeIfAny, appendInParts */

const HISTORY_DAYS = 90;
const HISTORY_TICK = 30 * 1000;
const HISTORY_CELL = 72; // ширина одного интервала на графике, px
const HISTORY_LEVEL = 26; // высота одной ступени, px
const HISTORY_OVERVIEW = 32; // столько интервалов видно почти без прокрутки
const HISTORY_MAX_CELLS = 3000; // длиннее шкалу не строим
const HISTORY_MINUTE = 60 * 1000;
const HISTORY_INTERVALS = {
  '5m': 5 * HISTORY_MINUTE,
  '15m': 15 * HISTORY_MINUTE,
  '30m': 30 * HISTORY_MINUTE,
  '1h': 60 * HISTORY_MINUTE,
  '3h': 180 * HISTORY_MINUTE,
  '6h': 360 * HISTORY_MINUTE,
  '1d': 1440 * HISTORY_MINUTE,
};
// Снизу вверх; цвета те же, что у счётчиков
const HISTORY_STATUSES = ['offline', 'ready', 'printing', 'paused', 'error'];

let statusHistory = []; // { printerId, ts, status }; status null — программа закрыта
const historySession = new Map(); // принтер → статус, записанный в этом запуске
const historyStartedAt = Date.now();
let historyLastTick = 0;

/** У завершённой печати принтер свободен; неизвестное состояние — нет связи. */
function getHistoryStatus(status) {
  if (status === 'complete') return 'ready';
  return HISTORY_STATUSES.includes(status) ? status : 'offline';
}

const eventLogQueue = {}; // журнал → записи, ещё не отправленные на диск

/** Дописывает запись в журнал; записи за секунду уходят одной пачкой. */
function queueEventLog(name, record) {
  if (!eventLogQueue[name]) {
    eventLogQueue[name] = [];
    setTimeout(() => flushEventLog(name), 1000);
  }
  eventLogQueue[name].push(record);
}

function flushEventLog(name) {
  const records = eventLogQueue[name];
  delete eventLogQueue[name];
  if (!records?.length) return;
  window.electronAPI.appendEventLog(name, records).catch((error) => {
    console.error(`[${name}] Could not save:`, error);
  });
}

window.addEventListener('pagehide', () => Object.keys(eventLogQueue).forEach(flushEventLog));

function addHistoryRecord(record) {
  statusHistory.push(record);
  queueEventLog('statusHistory', record);
}

/** Отмечает, что после момента ts программа за принтерами не следила. */
function closeHistoryAt(ts) {
  const last = new Map(statusHistory.map((item) => [item.printerId, item.status]));
  for (const [printerId, status] of last) {
    if (status !== null) addHistoryRecord({ printerId, ts, status: null });
  }
  historySession.clear();
}

function recordPrinterStatus(printer) {
  if (!historyLastTick) return; // история ещё не загружена
  const printerId = String(printer.id);
  const status = getHistoryStatus(printer.status);
  if (historySession.get(printerId) === status) return;
  // Сразу после запуска «не в сети» — это ещё не ответивший принтер;
  // когда принтеров сотни, до последних очередь доходит не сразу
  const starting = Date.now() - historyStartedAt < (printer.lastUpdate ? 15000 : 120000);
  if (starting && status === 'offline' && !historySession.has(printerId)) return;

  historySession.set(printerId, status);
  addHistoryRecord({ printerId, ts: Date.now(), status });
}

function tickStatusHistory() {
  const now = Date.now();
  // Компьютер спал: в это время статусы неизвестны
  if (now - historyLastTick > 4 * HISTORY_TICK) closeHistoryAt(historyLastTick);
  historyLastTick = now;
  localStorage.setItem('statusHistoryLastTick', String(now));
  printers.forEach(recordPrinterStatus);
}

async function startStatusHistory() {
  const saved = await window.electronAPI.readEventLog('statusHistory');
  const oldest = Date.now() - HISTORY_DAYS * 24 * 60 * HISTORY_MINUTE;
  statusHistory = saved.filter((item) => item.ts >= oldest);
  if (statusHistory.length < saved.length) rewriteStatusHistory();
  const lastTick = Number(localStorage.getItem('statusHistoryLastTick'));
  const lastRecord = Math.max(0, ...statusHistory.slice(-1).map((item) => item.ts));
  closeHistoryAt(Math.max(lastTick, lastRecord));
  historyLastTick = Date.now();
  tickStatusHistory();
  setInterval(tickStatusHistory, HISTORY_TICK);
}

function rewriteStatusHistory() {
  delete eventLogQueue.statusHistory; // эти записи уже есть в statusHistory
  window.electronAPI.rewriteEventLog('statusHistory', statusHistory);
}

/** Удаляет историю; keep решает, какие принтеры оставить. */
function clearStatusHistory(keep = () => false) {
  statusHistory = statusHistory.filter((item) => keep(item.printerId));
  for (const printerId of historySession.keys()) {
    if (!keep(printerId)) historySession.delete(printerId);
  }
  rewriteStatusHistory();
}

/** Записи истории и события аналитики, разложенные по принтерам. */
function groupHistory() {
  const group = (items) => {
    const groups = new Map();
    for (const item of items) {
      const id = String(item.printerId);
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(item);
    }
    return groups;
  };
  return { own: group(statusHistory), old: group(analytics.events) };
}

/** Отрезки { from, to, status } одного принтера за период. */
function getHistorySegments(printerId, since, until, groups = groupHistory()) {
  const own = groups.own.get(printerId) ?? [];
  const recordedFrom = own[0]?.ts ?? Infinity;
  // До появления этой истории смены статусов записывала аналитика. Статус между ними
  // известен, только если следующая запись начинается с того же состояния
  const old = (groups.old.get(printerId) ?? [])
    .filter((e) => e.ts < recordedFrom)
    .sort((a, b) => a.ts - b.ts);
  const points = old.map((e, i) => ({
    ts: e.ts,
    status: old[i + 1]?.from === e.to ? getHistoryStatus(e.to) : null,
  }));
  points.push(...own);

  const segments = [];
  points.forEach(({ ts, status }, i) => {
    const from = Math.max(ts, since);
    const to = Math.min(points[i + 1]?.ts ?? Date.now(), until);
    if (!status || to <= from) return;
    const last = segments.at(-1);
    if (last && last.status === status && last.to === from) last.to = to;
    else segments.push({ from, to, status });
  });
  return segments;
}

function formatHistoryDuration(ms) {
  const minutes = Math.round(ms / HISTORY_MINUTE);
  if (minutes < 1) return `${Math.round(ms / 1000)} ${t('time_s')}`;
  const hours = Math.floor(minutes / 60);
  const rest = `${minutes % 60} ${t('time_m')}`;
  return hours ? `${hours} ${t('time_h')} ${rest}` : rest;
}

const formatHistoryTime = (ts) =>
  new Date(ts).toLocaleTimeString(currentLang, { hour: '2-digit', minute: '2-digit' });
const formatHistoryDate = (ts) =>
  new Date(ts).toLocaleDateString(currentLang, { day: 'numeric', month: 'short' });

function openHistoryModal() {
  const interval = document.getElementById('historyInterval');
  if (!interval.options.length) {
    for (const key of Object.keys(HISTORY_INTERVALS)) {
      interval.add(new Option('', key, key === '15m', key === '15m'));
    }
  }
  document.getElementById('historyModal').style.display = 'block';
  renderStatusHistory();
}

function closeHistoryModal() {
  document.getElementById('historyModal').style.display = 'none';
}

/** Список принтеров и названия интервалов: принтеры и язык могли поменяться. */
function updateHistoryFilters() {
  const printer = document.getElementById('historyPrinter');
  const selected = printer.value;
  printer.replaceChildren(new Option(t('all_printers'), 'all'));
  for (const { id, name } of printers) printer.add(new Option(name, String(id)));
  printer.value = selected;
  if (printer.selectedIndex < 0) printer.value = 'all';

  for (const option of document.getElementById('historyInterval').options) {
    option.textContent = t(`history_${option.value}`);
  }
  document.getElementById('historyCustomRange').hidden =
    document.getElementById('historyPeriod').value !== 'custom';
}

function getHistoryRange() {
  const { since, until } = getAnalyticsRange(
    document.getElementById('historyPeriod').value,
    getCustomRangeIfAny('history'),
  );
  return { since, until: Math.min(until, Date.now()) };
}

/** Выбран другой период: интервал подбирается так, чтобы период был виден почти целиком. */
function changeHistoryPeriod() {
  const { since, until } = getHistoryRange();
  const fitting = Object.keys(HISTORY_INTERVALS).find(
    (key) => (until - since) / HISTORY_INTERVALS[key] <= HISTORY_OVERVIEW,
  );
  document.getElementById('historyInterval').value = fitting ?? '1d';
  renderStatusHistory();
}

/** График: по строке на принтер, ступени — статусы, площадь под линией закрашена цветом статуса. */
function renderStatusHistory() {
  updateHistoryFilters();
  const printerId = document.getElementById('historyPrinter').value;
  const historyInterval = document.getElementById('historyInterval').value;
  const { since, until } = getHistoryRange();
  // Мелкий интервал на длинном периоде дал бы бесконечную шкалу
  for (const option of document.getElementById('historyInterval').options) {
    option.disabled =
      option.value !== '1d' &&
      (until - since) / HISTORY_INTERVALS[option.value] > HISTORY_MAX_CELLS;
  }
  const groups = groupHistory();
  const rows = printers
    .filter((p) => printerId === 'all' || String(p.id) === printerId)
    .map((p) => ({ name: p.name, segments: getHistorySegments(String(p.id), since, until, groups) }))
    .filter((row) => row.segments.length);
  const card = document.getElementById('historyContent');
  card.replaceChildren();

  const element = (className, parent, text = '') => {
    const node = document.createElement('div');
    node.className = className;
    node.textContent = text;
    parent.append(node);
    return node;
  };
  if (!rows.length) {
    element('analytics-empty', card, t('history_empty'));
    return;
  }

  // Шкала показывает весь выбранный период, деления — на ровных отметках местного времени
  const step = HISTORY_INTERVALS[historyInterval];
  const offset = new Date(since).getTimezoneOffset() * HISTORY_MINUTE;
  const start = Math.floor((since - offset) / step) * step + offset;
  const cells = Math.max(1, Math.ceil((until - start) / step));
  const toX = (ts) => ((ts - start) / step) * HISTORY_CELL;

  const scroll = element('history-scroll', card);
  const chart = element('history-chart', scroll);
  chart.style.width = `${cells * HISTORY_CELL + 90}px`;
  const tooltip = element('history-tooltip', card);
  tooltip.hidden = true;

  const rowsBox = element('history-rows', chart);
  appendInParts(rowsBox, rows, ({ name, segments }) => {
    element('history-name', rowsBox, `🖨️ ${name}`);
    const row = element('history-row', rowsBox);
    const axis = element('history-axis', row);
    [...HISTORY_STATUSES].reverse().forEach((status) => {
      element(`history-level history-${status}`, axis, t(`history_${status}`));
    });
    const plot = element('history-plot', row);
    plot.style.width = `${cells * HISTORY_CELL}px`;
    for (const { from, to, status } of segments) {
      const bar = element(`history-bar history-${status}`, plot);
      bar.style.left = `${toX(from)}px`;
      bar.style.width = `${Math.max(1, toX(to) - toX(from))}px`;
      bar.style.height = `${(HISTORY_STATUSES.indexOf(status) + 1) * HISTORY_LEVEL - 8}px`;
      bar.onmousemove = (event) => {
        const day = formatHistoryDate(from);
        const endDay = formatHistoryDate(to) === day ? '' : `${formatHistoryDate(to)} `;
        tooltip.textContent =
          `${name}: ${t(`history_${status}`)}\n` +
          `${day} ${formatHistoryTime(from)} — ${endDay}${formatHistoryTime(to)}\n` +
          formatHistoryDuration(to - from);
        tooltip.hidden = false;
        const x = Math.min(event.clientX + 14, window.innerWidth - tooltip.offsetWidth - 10);
        tooltip.style.left = `${x}px`;
        tooltip.style.top = `${event.clientY - tooltip.offsetHeight - 10}px`;
      };
      bar.onmouseleave = () => {
        tooltip.hidden = true;
      };
    }

    const totals = {};
    for (const { from, to, status } of segments) {
      totals[status] = (totals[status] || 0) + to - from;
    }
    const legend = element('history-totals', rowsBox);
    for (const status of HISTORY_STATUSES.filter((s) => totals[s])) {
      const text = `${t(`history_${status}`)}: ${formatHistoryDuration(totals[status])}`;
      element(`history-total history-${status}`, legend, text);
    }
  });

  const times = element('history-times', chart);
  for (let i = 0; i <= cells; i++) {
    const ts = start + i * step;
    const midnight = new Date(ts).getHours() === 0 && new Date(ts).getMinutes() === 0;
    const label = element('history-time', times);
    label.style.left = `${90 + i * HISTORY_CELL}px`;
    label.textContent = historyInterval === '1d' ? formatHistoryDate(ts) : formatHistoryTime(ts);
    if (historyInterval !== '1d' && (midnight || i % 6 === 0)) {
      element('history-date', label, formatHistoryDate(ts));
    }
  }
  element('history-hint', card, t('history_hint'));
  scroll.scrollLeft = scroll.scrollWidth; // последние события
}
