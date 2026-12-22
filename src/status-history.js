/**
 * История статусов: запись смен состояния и график в окне «История».
 * Программа видит статусы, только пока запущена; время без неё остаётся на графике пустым.
 */
/* global printers, t, currentLang, analytics, getAnalyticsRange, getCustomRangeIfAny */

const HISTORY_DAYS = 90;
const HISTORY_TICK = 30 * 1000;
const HISTORY_CELL = 72; // ширина одного интервала на графике, px
const HISTORY_LEVEL = 26; // высота одной ступени, px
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

function saveStatusHistory() {
  const oldest = Date.now() - HISTORY_DAYS * 24 * 60 * HISTORY_MINUTE;
  statusHistory = statusHistory.filter((item) => item.ts >= oldest);
  window.electronAPI.storeSet('statusHistory', statusHistory).catch((error) => {
    console.error('[History] Could not save:', error);
  });
}

/** Отмечает, что после момента ts программа за принтерами не следила. */
function closeHistoryAt(ts) {
  const last = new Map(statusHistory.map((item) => [item.printerId, item.status]));
  for (const [printerId, status] of last) {
    if (status !== null) statusHistory.push({ printerId, ts, status: null });
  }
  historySession.clear();
}

function recordPrinterStatus(printer) {
  if (!historyLastTick) return; // история ещё не загружена
  const printerId = String(printer.id);
  const status = getHistoryStatus(printer.status);
  if (historySession.get(printerId) === status) return;
  // Сразу после запуска «не в сети» — это ещё не ответивший принтер
  const starting = Date.now() - historyStartedAt < 15000;
  if (starting && status === 'offline' && !historySession.has(printerId)) return;

  historySession.set(printerId, status);
  statusHistory.push({ printerId, ts: Date.now(), status });
  saveStatusHistory();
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
  const saved = await window.electronAPI.storeGet('statusHistory', []);
  statusHistory = Array.isArray(saved) ? saved : [];
  const lastTick = Number(localStorage.getItem('statusHistoryLastTick'));
  const lastRecord = Math.max(0, ...statusHistory.slice(-1).map((item) => item.ts));
  closeHistoryAt(Math.max(lastTick, lastRecord));
  historyLastTick = Date.now();
  tickStatusHistory();
  setInterval(tickStatusHistory, HISTORY_TICK);
}

/** Удаляет историю; keep решает, какие принтеры оставить. */
function clearStatusHistory(keep = () => false) {
  statusHistory = statusHistory.filter((item) => keep(item.printerId));
  for (const printerId of historySession.keys()) {
    if (!keep(printerId)) historySession.delete(printerId);
  }
  saveStatusHistory();
}

/** Отрезки { from, to, status } одного принтера за период. */
function getHistorySegments(printerId, since, until) {
  const own = statusHistory.filter((item) => item.printerId === printerId);
  const recordedFrom = own[0]?.ts ?? Infinity;
  // До появления этой истории смены статусов записывала аналитика. Статус между ними
  // известен, только если следующая запись начинается с того же состояния
  const old = analytics.events
    .filter((e) => String(e.printerId) === printerId && e.ts < recordedFrom)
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

/** График: по строке на принтер, ступени — статусы, площадь под линией закрашена цветом статуса. */
function renderStatusHistory() {
  updateHistoryFilters();
  const printerId = document.getElementById('historyPrinter').value;
  const historyInterval = document.getElementById('historyInterval').value;
  const { since, until } = getAnalyticsRange(
    document.getElementById('historyPeriod').value,
    getCustomRangeIfAny('history'),
  );
  const rows = printers
    .filter((p) => printerId === 'all' || String(p.id) === printerId)
    .map((p) => ({ name: p.name, segments: getHistorySegments(String(p.id), since, until) }))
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

  // Шкала начинается с первых данных, деления — на ровных отметках местного времени
  const step = HISTORY_INTERVALS[historyInterval];
  const first = Math.min(...rows.map((row) => row.segments[0].from));
  const last = Math.max(...rows.map((row) => row.segments.at(-1).to));
  const offset = new Date(first).getTimezoneOffset() * HISTORY_MINUTE;
  const start = Math.floor((first - offset) / step) * step + offset;
  const cells = Math.max(1, Math.ceil((last - start) / step));
  const toX = (ts) => ((ts - start) / step) * HISTORY_CELL;

  const scroll = element('history-scroll', card);
  const chart = element('history-chart', scroll);
  chart.style.width = `${cells * HISTORY_CELL + 90}px`;
  const tooltip = element('history-tooltip', card);
  tooltip.hidden = true;

  for (const { name, segments } of rows) {
    element('history-name', chart, `🖨️ ${name}`);
    const row = element('history-row', chart);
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
    const legend = element('history-totals', chart);
    for (const status of HISTORY_STATUSES.filter((s) => totals[s])) {
      const text = `${t(`history_${status}`)}: ${formatHistoryDuration(totals[status])}`;
      element(`history-total history-${status}`, legend, text);
    }
  }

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
