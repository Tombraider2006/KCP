/**
 * Значок у часов: рисует состояние принтера, который раньше других потребует внимания,
 * и готовит подсказку с процентом выполнения. Показывает его main.js (updateTray).
 *
 * Порядок: ошибка → пауза → печать завершена (надо снять деталь) →
 * печатает (сначала тот, кто закончит раньше) → свободен → не в сети.
 */
/* global printers, currentLang, klipperFetch */

const TRAY_REFRESH_MS = 2000;
const TRAY_TOOLTIP_LIMIT = 127; // ограничение Windows
const TRAY_STATUSES = ['error', 'paused', 'complete', 'printing', 'ready', 'offline'];
const TRAY_COLORS = {
  error: '#dc3545',
  paused: '#fd7e14',
  complete: '#28a745',
  printing: '#28a745', // кайма; заполнение — TRAY_PROGRESS_COLOR
  ready: '#e0a800',
  offline: '#6c757d',
};
const TRAY_PROGRESS_COLOR = '#1e7fe0';
const TRAY_TEXT = {
  ru: {
    error: 'ошибка',
    paused: 'пауза',
    complete: 'готово, 100%',
    printing: 'печать',
    ready: 'свободен',
    offline: 'не в сети',
    empty: 'Нет принтеров',
    left: 'ост.',
    more: 'ещё',
    h: 'ч',
    m: 'мин',
  },
  en: {
    error: 'error',
    paused: 'paused',
    complete: 'done, 100%',
    printing: 'printing',
    ready: 'idle',
    offline: 'offline',
    empty: 'No printers',
    left: 'left',
    more: 'more',
    h: 'h',
    m: 'min',
  },
};

const SLICER_ESTIMATE_TTL = 10 * 60 * 1000; // файл могли заменить под тем же именем
const SLICER_ESTIMATE_RETRY = 60 * 1000;
const slicerEstimates = new WeakMap(); // принтер → { filename, seconds, expires }

/** Запрашивает у Moonraker время печати, рассчитанное слайсером для текущего файла. */
async function loadSlicerEstimate(printer) {
  const filename = printer.data?.print_stats?.filename;
  if (printer.type === 'bambu' || !filename) return;
  if (printer.status !== 'printing' && printer.status !== 'paused') return;

  const saved = slicerEstimates.get(printer);
  if (saved?.filename === filename && Date.now() < saved.expires) return;

  // Запись до ответа не даёт отправить второй такой же запрос
  const estimate = {
    filename,
    seconds: saved?.filename === filename ? saved.seconds : null,
    expires: Date.now() + SLICER_ESTIMATE_RETRY,
  };
  slicerEstimates.set(printer, estimate);
  try {
    const response = await klipperFetch(
      printer,
      `/server/files/metadata?filename=${encodeURIComponent(filename)}`,
      { timeout: 8000 },
    );
    if (!response.ok) return;
    const seconds = (await response.json()).result?.estimated_time;
    if (seconds > 0) {
      estimate.seconds = seconds;
      estimate.expires = Date.now() + SLICER_ESTIMATE_TTL;
    }
  } catch (error) {
    console.log(`[Tray] ${printer.name}: no slicer estimate`, error);
  }
}

/**
 * Остаток печати Klipper в минутах; rough — грубая оценка без данных слайсера.
 * print_duration не включает нагрев и паузы.
 */
function getKlipperTimeLeft(printer) {
  const data = printer.data || {};
  const elapsed = data.print_stats?.print_duration;
  const fileProgress = data.virtual_sdcard?.progress;
  const shownProgress = data.display_status?.progress;
  const saved = slicerEstimates.get(printer);
  const total = saved?.filename === data.print_stats?.filename ? saved?.seconds : null;

  if (total) {
    // Команды M73 в файле: процент посчитан слайсером по времени, а не по объёму файла.
    // Без них Klipper подставляет в display_status долю прочитанного файла
    const hasTimeProgress =
      shownProgress > 0 && fileProgress > 0 && Math.abs(shownProgress - fileProgress) > 0.0005;
    if (hasTimeProgress) return { minutes: (total * (1 - shownProgress)) / 60, rough: false };
    if (elapsed >= 0 && elapsed < total) return { minutes: (total - elapsed) / 60, rough: false };
  }

  const done = fileProgress || shownProgress;
  if (done > 0.01 && elapsed > 0) return { minutes: (elapsed * (1 / done - 1)) / 60, rough: true };
  return null;
}

/** Состояние одного принтера: статус, процент и сколько минут осталось (null — неизвестно). */
function getTrayPrinterState(printer) {
  const status = TRAY_STATUSES.includes(printer.status) ? printer.status : 'offline';
  const data = printer.data || {};
  let percent = null;
  let minutesLeft = null;
  let rough = false;

  if (status === 'printing' || status === 'paused') {
    if (printer.type === 'bambu') {
      percent = data.print?.progress ?? null;
      minutesLeft = data.print?.remaining_time ?? null;
    } else {
      const shown = data.display_status?.progress ?? data.virtual_sdcard?.progress;
      if (shown !== undefined && shown !== null) percent = shown * 100;
      const left = getKlipperTimeLeft(printer);
      if (left) {
        minutesLeft = left.minutes;
        rough = left.rough;
      }
    }
    if (percent !== null) percent = Math.min(100, Math.max(0, Math.round(percent)));
  }
  return { name: printer.name, status, percent, minutesLeft, rough };
}

function getTrayStates(list) {
  return list
    .filter((printer) => !printer.licenseDisabled)
    .map(getTrayPrinterState)
    .sort(
      (a, b) =>
        TRAY_STATUSES.indexOf(a.status) - TRAY_STATUSES.indexOf(b.status) ||
        (a.minutesLeft ?? 1e9) - (b.minutesLeft ?? 1e9),
    );
}

function getTrayTooltip(states, lang) {
  const text = TRAY_TEXT[lang === 'ru' ? 'ru' : 'en'];
  if (!states.length) return text.empty;

  const lines = states.map((s) => {
    const name = s.name.length > 24 ? `${s.name.slice(0, 23)}…` : s.name;
    let line = `${name}: ${text[s.status]}`;
    if (s.percent !== null) line += ` ${s.percent}%`;
    if (s.status === 'printing' && s.minutesLeft !== null) {
      const minutes = Math.max(1, Math.round(s.minutesLeft));
      const hours = Math.floor(minutes / 60);
      line += `, ${text.left} ${s.rough ? '~' : ''}${hours ? `${hours} ${text.h} ` : ''}${minutes % 60} ${text.m}`;
    }
    return line;
  });

  // Не поместились все принтеры — показываем первые и число остальных
  for (let count = lines.length; count > 0; count--) {
    const rest = lines.length - count;
    const shown = lines.slice(0, count);
    if (rest) shown.push(`… ${text.more} ${rest}`);
    const tooltip = shown.join('\n');
    if (tooltip.length <= TRAY_TOOLTIP_LIMIT) return tooltip;
  }
  return lines[0].slice(0, TRAY_TOOLTIP_LIMIT);
}

/** Рисует значок: цветной круг со знаком состояния; у печати белый круг заполняется синим. */
function drawTrayIcon(state, size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d');
  c.scale(size / 16, size / 16);

  const circle = (radius) => {
    c.beginPath();
    c.arc(8, 8, radius, 0, Math.PI * 2);
  };
  const line = (...points) => {
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
  };

  c.fillStyle = TRAY_COLORS[state.status];
  circle(7.75);
  c.fill();
  c.fillStyle = c.strokeStyle = '#ffffff';
  c.lineWidth = 2;
  c.lineCap = c.lineJoin = 'round';

  switch (state.status) {
    case 'printing':
      circle(6);
      c.fill();
      c.fillStyle = TRAY_PROGRESS_COLOR;
      c.beginPath();
      c.moveTo(8, 8);
      c.arc(8, 8, 6.2, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * (state.percent || 0)) / 100);
      c.fill();
      break;
    case 'paused':
      line([6, 5], [6, 11]);
      line([10, 5], [10, 11]);
      break;
    case 'error':
      line([8, 4], [8, 8.5]);
      c.beginPath();
      c.arc(8, 11.9, 1.2, 0, Math.PI * 2);
      c.fill();
      break;
    case 'complete':
      break; // просто зелёный круг
    case 'ready':
      circle(2.6);
      c.fill();
      break;
    default:
      line([5.5, 5.5], [10.5, 10.5]);
      line([10.5, 5.5], [5.5, 10.5]);
  }
  return canvas.toDataURL('image/png');
}

let trayIconSize = 16;
let lastTrayKey = '';

async function refreshTray() {
  printers.forEach(loadSlicerEstimate);
  const states = getTrayStates(printers);
  const tooltip = getTrayTooltip(states, currentLang);
  const first = states[0] || { status: 'offline', percent: null };
  const key = JSON.stringify([first.status, first.percent, tooltip, trayIconSize]);
  if (key === lastTrayKey) return;

  // В ответ приходит нужный размер значка: он зависит от масштаба экрана
  const size = await window.electronAPI.updateTray({
    icon: drawTrayIcon(first, trayIconSize),
    tooltip,
  });
  lastTrayKey = key;
  if (size && size !== trayIconSize) {
    trayIconSize = size;
    await refreshTray();
  }
}

if (window.electronAPI?.updateTray) {
  setInterval(() => {
    refreshTray().catch((error) => console.error('[Tray]', error));
  }, TRAY_REFRESH_MS);
}
