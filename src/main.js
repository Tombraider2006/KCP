import {
  app,
  BrowserWindow,
  ipcMain,
  shell,
  Menu,
  dialog,
  Tray,
  nativeImage,
  screen,
  webFrameMain,
} from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import fs, { readFileSync } from 'fs';
import os from 'os';
import CachedStore from './cached-store.js';
import {
  hasEventLog,
  readEventLog,
  appendEventLog,
  rewriteEventLog,
} from './event-log.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const packageJson = JSON.parse(readFileSync(path.join(__dirname, '../package.json'), 'utf-8'));
const APP_VERSION = packageJson.version;

// Локальные модули
import { encrypt, decrypt } from './encryption.js';
import DiagnosticsReporter from './diagnostics.js';
import BambuLabAdapter from './bambu-printer-adapter.js';
import TuyaAdapter from './tuya-adapter.js';
import HomeAssistantAdapter from './homeassistant-adapter.js';
import WebServer from './web-server.js';
import { checkForUpdates } from './update-checker.js';
import { autoMigrate, forceCleanup } from './data-migration.js';
import {
  t,
  loadLanguages,
  selectLanguage,
  getLanguages,
  getLocalization,
} from './localization.js';

const store = new CachedStore();
const reporter = new DiagnosticsReporter();

let mainWindow;
let tabsWindow = null;
let tray = null;
let isQuitting = false; // настоящий выход, а не закрытие окна в значок
const printerTabs = new Map();

const bambuConnections = new Map();
const tuyaConnections = new Map();
let globalTuyaAdapter = null;
let globalHomeAssistantAdapter = null;

import { StructuredPrinterManager } from './data-structures.js';
const structuredManager = new StructuredPrinterManager(store, bambuConnections);
const webServer = new WebServer(store, bambuConnections, structuredManager);
let isWebServerEnabled = false;

// ============================================================================
// TABLE OF CONTENTS - Main Application Entry Point (Electron Main Process)
// ============================================================================
//
// DOMAIN 1: APPLICATION INITIALIZATION & LIFECYCLE (Lines 176-273)
//  1.1 Single Instance Lock (176-188)
//  1.2 Data Migration & Integrity (190-273)
//      - performStartupMigration() (191-215)
//      - diagnoseDataIntegrity() (217-273)
//
// DOMAIN 2: WINDOW MANAGEMENT (Lines 275-1610)
//  2.1 Main Window (275-364)
//      - createMainWindow() (275-309)
//      - getIconPath() (311-320)
//  2.2 Application Menu (364-1493)
//      - createApplicationMenu() (364-512)
//  2.3 Update Checker (1499-1625)
//  2.4 Tabs Window (1626-1738)
//      - createTabsWindow() (1626-1670)
//      - addPrinterTab() (1671-1712)
//      - focusPrinterTab() (1713-1737)
//
// DOMAIN 3: BAMBU LAB INTEGRATION (Lines 1740-2845)
//  3.1 MQTT Connection Management (1740-2051)
//      - testBambuConnection() (1745-1805)
//      - closeBambuConnection() (1806-1817)
//      - getBambuPrinterData() (1818-1853)
//      - requestBambuStatus() (1854-1861)
//  3.2 IPC Handlers (2052-2084)
//      - test-bambu-connection, close-bambu-connection
//      - get-bambu-printer-data, request-bambu-status
//  3.3 Camera Management (2846-3082)
//      - fetchBambuCamera() (2858-2977)
//      - startCameraUpdates() (2978-3059)
//      - stopCameraUpdates() (3060-3068)
//      - IPC handlers: start-camera-updates, stop-camera-updates
//      - bambu-control (3083-3162)
//  3.4 File Operations (3163-3212)
//      - bambu-upload-file (3163-3187)
//      - bambu-start-print (3188-3211)
//
// DOMAIN 4: SMART PLUGS INTEGRATION (Lines 2084-2529)
//  4.1 Tuya Cloud IPC Handlers (2084-2297)
//      - setup-tuya, tuya-get-devices, tuya-link-device, tuya-unlink-device
//      - tuya-control-device, tuya-get-energy-stats, tuya-get-device-status
//  4.2 Home Assistant IPC Handlers (2297-2529)
//      - setup-homeassistant, ha-get-switches, ha-control-switch
//      - ha-get-switch-status, ha-link-device, ha-unlink-device
//      - ha-reconnect, reconnectHomeAssistant()
//
// DOMAIN 5: AUTOMATION & EVENT HANDLERS (Lines 2530-3453)
//  5.1 Tuya Automation (2530-2735)
//      - handlePrintComplete() (2540-2611)
//      - handlePrintError() (2612-2661)
//      - handleOverheat() (2662-2719)
//      - cancelScheduledShutdown() (2720-2735)
//  5.2 Menu Event Handlers (2736-2765)
//      - menu-settings, show-telegram-help, show-bambu-help
//  5.3 Bambu Interface Communication (2766-2845)
//      - bambu-interface-ready, request-bambu-data
//      - sendBambuDataToInterface() (2777-2844)
//      - send-bambu-data
//
// DOMAIN 6: DIAGNOSTICS & TELEMETRY (Lines 3213-3288)
//  6.1 IPC Handlers (3213-3287)
//      - diagnostics-track-printer-added, diagnostics-update-printers
//      - diagnostics-track-feature, diagnostics-track-analytics-view
//      - diagnostics-track-export, diagnostics-track-smartplug-config
//      - diagnostics-update-smartplugs-stats, diagnostics-track-batch-add
//      - diagnostics-track-network-scan, diagnostics-track-print-event
//      - diagnostics-update-temperatures, diagnostics-track-manual-plug-toggle
//      - diagnostics-track-webserver-start, diagnostics-track-analytics-open
//      - diagnostics-track-help-page-open, diagnostics-force-sync
//      - diagnostics-set-theme, diagnostics-set-webserver
//
// DOMAIN 7: WEB SERVER (Lines 3289-3452)
//  7.1 Management Functions (3294-3451)
//      - start-web-server (3294-3335)
//      - stop-web-server (3336-3361)
//      - get-web-server-info (3366-3368)
//      - open-web-interface (3373-3380)
//      - open-external-link (3385-3393)
//      - get-network-interfaces (3398-3417)
//      - notifyWebServerPrinterUpdate() (3418-3427)
//      - notifyWebServerPrinterStatus() (3428-3436)
//      - update-printer-data (3437-3451)
//
// DOMAIN 8: UPDATE CHECKER (Lines 3454-3557)
//  8.1 Functions (3459-3555)
//      - IPC handlers: check-for-updates, open-release-page
//
// DOMAIN 9: IPC GENERAL HANDLERS (Lines 1862-2028)
//  9.1 Window & Navigation (1862-1931)
//      - open-external, open-printer-window, focus-printer-window
//      - close-printer-tab, focus-main-window
//  9.2 Application Info (1931-2028)
//      - get-app-version, store-get, store-set
//      - migrate-data, force-cleanup, diagnose-data
//      - encrypt-data, decrypt-data, scan-network
//
// DOMAIN 11: APPLICATION LIFECYCLE EVENTS (Lines 3596-3749)
//  11.1 Startup (3596-3716)
//      - app.whenReady() with initialization
//      - Auto-start web server, Tuya, Home Assistant adapters
//      - Update checker on startup
//  11.2 Shutdown (3718-3749)
//      - window-all-closed handler
//      - before-quit cleanup (web server, connections)
//
// ============================================================================

// Single instance lock - должен быть в начале
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', (event, commandLine, workingDirectory) => {
    showMainWindow();
  });
}

// Автоматическая миграция данных при запуске
async function performStartupMigration() {
  try {
    // Тихо проверяем целостность данных
    const diagnostics = await diagnoseDataIntegrity();

    // Выполняем миграцию только если есть проблемы
    if (!diagnostics.isValid) {
      const result = await autoMigrate();
      store.reload(); // миграция пишет в файл сама

      if (result.success && !result.skipped) {
        console.log('[DataMigration] ✅ Fixed data issues automatically');
      }
    }
  } catch (error) {
    // Только при критических ошибках показываем в консоли
    console.error('[DataMigration] ❌ Critical error:', error.message);

    try {
      await forceCleanup();
      store.reload();
      console.log('[DataMigration] ✅ Reset to defaults');
    } catch (cleanupError) {
      console.error('[DataMigration] ❌ Reset failed:', cleanupError.message);
    }
  }
}

// Функция диагностики целостности данных
async function diagnoseDataIntegrity() {
  const issues = [];
  const data = {};

  try {
    // Check printers data
    const printers = store.get('printers', []);
    data.printers = printers;
    if (!Array.isArray(printers)) {
      issues.push('printers: not an array');
    } else {
      printers.forEach((printer, index) => {
        if (!printer.id || !printer.name || !printer.ip) {
          issues.push(`printer[${index}]: missing required fields`);
        }
      });
    }

    // Check analytics data
    const analytics = store.get('analytics');
    data.analytics = analytics;
    if (analytics && typeof analytics !== 'object') {
      issues.push('analytics: invalid format');
    }

    // Check data version
    const dataVersion = store.get('dataVersion');
    data.dataVersion = dataVersion;

    return {
      isValid: issues.length === 0,
      issues,
      data,
      summary: {
        printersCount: Array.isArray(printers) ? printers.length : 0,
        hasAnalytics: !!analytics,
        dataVersion: dataVersion || 'Unknown',
      },
    };
  } catch (error) {
    return {
      isValid: false,
      issues: [`diagnosis error: ${error.message}`],
      data: {},
      summary: {},
    };
  }
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1200,
    minHeight: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.resolve(__dirname, 'preload.cjs'),
      // Свёрнутое в значок окно продолжает опрашивать принтеры в обычном темпе
      backgroundThrottling: false,
    },
    icon: getIconPath(),
    title: `3D Printer Control Panel v${APP_VERSION}`,
    show: false,
  });

  mainWindow.loadFile('src/index.html');

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  if (process.argv.includes('--dev')) {
    // mainWindow.webContents.openDevTools(); // Отключено для продакшена
  }

  createApplicationMenu();
  createTray();

  // Сворачиваем в значок у часов (если значок создать не удалось — как обычно, на панель задач)
  mainWindow.on('minimize', () => {
    if (tray) mainWindow.hide();
  });

  // Опция «При закрытии приложения — сворачивать» действует только на крестик окна
  mainWindow.on('close', (event) => {
    if (isQuitting || !tray || !store.get('closeToTray', false)) return;
    if (!isCloseButtonClick(mainWindow)) return;
    event.preventDefault();
    mainWindow.hide();
  });

  // Завершение сеанса Windows не должно упираться в сворачивание
  mainWindow.on('session-end', () => {
    isQuitting = true;
  });

  mainWindow.on('closed', () => {
    if (tabsWindow && !tabsWindow.isDestroyed()) {
      tabsWindow.close();
    }
    mainWindow = null;
  });
}

/**
 * Нажат ли крестик окна. Windows присылает одинаковое событие и от крестика, и от «Закрыть окно»
 * на панели задач, поэтому смотрим, где курсор. На других системах различить их нельзя.
 */
function isCloseButtonClick(window) {
  if (process.platform !== 'win32') return true;
  const cursor = screen.getCursorScreenPoint();
  const { x, y, width } = window.getBounds();
  const fromRight = x + width - cursor.x;
  const fromTop = cursor.y - y;
  return fromRight >= 0 && fromRight <= 64 && fromTop >= 0 && fromTop <= 44;
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createTray() {
  if (tray) return;
  try {
    tray = new Tray(getIconPath());
  } catch (error) {
    console.error('[Tray] Could not create tray icon:', error);
    return;
  }
  tray.setToolTip('3D Printer Control Panel');
  tray.on('click', showMainWindow);
  updateTrayMenu();
}

function updateTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: t('menu_open'), click: showMainWindow },
      { type: 'separator' },
      { label: t('menu_exit'), click: () => app.quit() },
    ]),
  );
}

// Картинку и подсказку готовит tray-status.js; в ответ — размер значка для текущего масштаба
ipcMain.handle('update-tray', (event, { icon, tooltip }) => {
  if (!tray) return null;
  const image = nativeImage.createFromDataURL(icon);
  if (!image.isEmpty()) tray.setImage(image);
  tray.setToolTip(tooltip);
  return Math.round(16 * screen.getPrimaryDisplay().scaleFactor);
});

function getIconPath() {
  switch (process.platform) {
    case 'darwin':
      return path.join(__dirname, '../icons/icon.icns');
    case 'win32':
      return path.join(__dirname, '../icons/icon.ico');
    default:
      return path.join(__dirname, '../icons/icon.png');
  }
}

// Файлы языков, поставляемые с программой: рядом с exe, а при запуске из исходников — в корне
function getBuiltInLanguagesDir() {
  const nearProgram = path.join(path.dirname(app.getAppPath()), '..', 'languages');
  return fs.existsSync(path.join(nearProgram, 'en.txt'))
    ? nearProgram
    : path.join(app.getAppPath(), 'languages');
}

// Здесь переводы хранила версия 1.6.67; на macOS и Linux папка программы закрыта для записи,
// поэтому там это место остаётся основным
function getUserLanguagesDir() {
  return path.join(app.getPath('userData'), 'languages');
}

/** Папка, куда пользователь кладёт свой файл локализации. */
function getLanguagesDir() {
  return process.platform === 'win32' ? path.resolve(getBuiltInLanguagesDir()) : getUserLanguagesDir();
}

function initLanguages() {
  loadLanguages([getBuiltInLanguagesDir(), getUserLanguagesDir()]);
  selectLanguage(store.get('appLanguage', null), app.getLocale());
}

function setLanguage(code) {
  store.set('appLanguage', code);
  selectLanguage(code);
  createApplicationMenu();
  updateTrayMenu();
  for (const window of [mainWindow, tabsWindow]) {
    if (window && !window.isDestroyed()) window.webContents.send('language-changed', code);
  }
}

ipcMain.handle('get-languages-folder', () => getLanguagesDir());

// Окно с сообщением или вопросом; возвращает номер нажатой кнопки
ipcMain.handle('show-message', async (event, { type, message, detail, buttons }) => {
  const { response } = await dialog.showMessageBox(BrowserWindow.fromWebContents(event.sender), {
    type,
    title: '3D Printer Control Panel',
    message,
    detail,
    buttons,
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  return response;
});

ipcMain.handle('open-languages-folder', () => {
  const folder = getLanguagesDir();
  fs.mkdirSync(folder, { recursive: true });
  return shell.openPath(folder);
});

ipcMain.on('get-localization', (event) => {
  event.returnValue = getLocalization();
});

// Окна настроек открывает главное окно
function openSettings(section) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  showMainWindow();
  mainWindow.webContents.send('menu-settings', section);
}

function createApplicationMenu() {
  const currentLanguage = getLocalization().language;

  const template = [
    {
      label: t('menu_file'),
      submenu: [
        {
          label: t('menu_exit'),
          accelerator: process.platform === 'darwin' ? 'Cmd+Q' : 'Ctrl+Q',
          click: () => {
            app.quit();
          },
        },
      ],
    },
    {
      label: t('menu_view'),
      submenu: [
        { role: 'reload', label: t('menu_reload') },
        { role: 'forceReload', label: t('menu_force_reload') },
        { type: 'separator' },
        { role: 'resetZoom', label: t('menu_reset_zoom') },
        { role: 'zoomIn', label: t('menu_zoom_in') },
        { role: 'zoomOut', label: t('menu_zoom_out') },
        { type: 'separator' },
        { role: 'togglefullscreen', label: t('menu_fullscreen') },
        { role: 'minimize', label: t('menu_minimize') },
        { type: 'separator' },
        {
          label: t('menu_logs'),
          type: 'checkbox',
          checked: store.get('showEventLog', false),
          click: (menuItem) => {
            const visible = !store.get('showEventLog', false);
            store.set('showEventLog', visible);
            menuItem.checked = visible;
            mainWindow?.webContents.send('event-log-visible', visible);
          },
        },
      ],
    },
    {
      label: t('menu_settings'),
      submenu: [
        {
          label: t('menu_printers'),
          accelerator: 'CmdOrCtrl+N',
          click: () => openSettings('printers'),
        },
        {
          label: t('menu_telegram'),
          accelerator: 'CmdOrCtrl+Shift+T',
          click: () => openSettings('telegram'),
        },
        {
          label: t('menu_smart_plugs'),
          click: () => openSettings('smart-plugs'),
        },
        { type: 'separator' },
        {
          label: t('menu_close_to_tray'),
          type: 'checkbox',
          checked: store.get('closeToTray', false),
          click: (menuItem) => {
            const enabled = !store.get('closeToTray', false);
            store.set('closeToTray', enabled);
            menuItem.checked = enabled;
          },
        },
      ],
    },
    {
      label: 'Language',
      submenu: [
        ...getLanguages().map(({ code, name }) => ({
          label: name,
          type: 'radio',
          checked: code === currentLanguage,
          click: () => setLanguage(code),
        })),
        { type: 'separator' },
        {
          label: t('menu_own_localization'),
          click: () => {
            showMainWindow();
            mainWindow?.webContents.send('show-localization-modal');
          },
        },
      ],
    },
    {
      label: t('menu_help'),
      submenu: [
        {
          label: t('menu_help'),
          click: () => {
            if (mainWindow) {
              mainWindow.webContents.send('show-telegram-help-modal');
            }
          },
        },
        {
          label: t('menu_bambu_help'),
          click: () => {
            if (mainWindow) {
              mainWindow.webContents.send('show-bambu-help-modal');
            }
          },
        },
        { type: 'separator' },
        {
          label: t('menu_check_updates'),
          click: () => {
            if (mainWindow) {
              mainWindow.webContents.send('check-updates-menu');
            }
          },
        },
        { type: 'separator' },
        {
          label: t('menu_diagnostics'),
          click: () => {
            const diagnosticsWindow = new BrowserWindow({
              width: 900,
              height: 700,
              parent: mainWindow,
              modal: true,
              webPreferences: {
                nodeIntegration: true,
                contextIsolation: false,
                enableRemoteModule: true,
                preload: path.join(__dirname, 'preload.cjs'),
              },
            });
            diagnosticsWindow.loadFile('src/data-diagnostics.html');
          },
        },
        { role: 'toggleDevTools', label: t('menu_dev_tools') },
        { type: 'separator' },
        {
          label: t('menu_about'),
          click: () => {
            showMainWindow();
            if (mainWindow) mainWindow.webContents.send('show-about-modal');
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function createTabsWindow() {
  if (tabsWindow && !tabsWindow.isDestroyed()) {
    // Показываем окно если оно скрыто или свернуто
    if (!tabsWindow.isVisible()) {
      tabsWindow.show();
    }
    if (tabsWindow.isMinimized()) {
      tabsWindow.restore();
    }
    tabsWindow.focus();
    return tabsWindow;
  }

  tabsWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false,
      allowRunningInsecureContent: true,
    },
    title: `3D Printer Interfaces - v${APP_VERSION}`,
    icon: getIconPath(),
    show: true, // Показываем окно сразу
    autoHideMenuBar: true,
  });

  tabsWindow.loadFile('src/printer-tabs-window.html');

  // DevTools отключены для продакшена
  // tabsWindow.webContents.openDevTools();

  setupPrinterInterfaceFrames(tabsWindow.webContents);

  tabsWindow.on('closed', () => {
    tabsWindow = null;
    [...printerTabs.keys()].forEach(stopCameraUpdates);
    printerTabs.clear();
  });

  // Tabs window created and shown

  return tabsWindow;
}

/** Вкладка, которой принадлежит адрес страницы принтера. */
function findPrinterTabByUrl(url) {
  let address;
  try {
    address = new URL(url);
  } catch {
    return undefined;
  }
  if (address.protocol !== 'http:') return undefined;
  return [...printerTabs.values()].find(
    (tab) =>
      tab.type !== 'bambu' &&
      tab.ip === address.hostname &&
      Number(tab.webPort) === Number(address.port || 80),
  );
}

/**
 * Веб-интерфейс Klipper (Fluidd, Mainsail) открыт во вкладке как встроенная страница.
 * Передать логин в адресе (http://логин:пароль@ip) нельзя: Chromium такие встроенные
 * страницы блокирует. Поэтому страница открывается без пароля, а форму входа заполняем сами.
 */
function setupPrinterInterfaceFrames(contents) {
  contents.on('did-frame-finish-load', (event, isMainFrame, processId, routingId) => {
    if (isMainFrame) return;
    const frame = webFrameMain.fromId(processId, routingId);
    const tab = frame && findPrinterTabByUrl(frame.url);
    if (!tab?.authUsername || !tab.authPassword) return;
    const credentials = JSON.stringify([tab.authUsername, tab.authPassword]);
    frame
      .executeJavaScript(`(${fillKlipperLoginForm})(...${credentials})`)
      .catch((error) => console.log('[PrinterTabs] Login form:', error.message));
  });

  contents.on('did-fail-load', async (event, errorCode, description, url, isMainFrame) => {
    const ERR_ABORTED = -3;
    if (isMainFrame || errorCode === ERR_ABORTED) return;
    const tab = findPrinterTabByUrl(url);
    if (!tab) return;

    // Порт веб-интерфейса мог быть указан неверно: ищем Fluidd/Mainsail на других портах
    const { findKlipperWebPort } = await import('./network-scanner.js');
    const webPort = await findKlipperWebPort(tab.ip);
    if (webPort && webPort !== Number(tab.webPort)) {
      sendPrinterTabAction(tab.id, 'web-port', webPort);
    } else if (!contents.isDestroyed()) {
      contents.send('printer-interface-failed', tab.id, description);
    }
  });
}

/** Выполняется внутри страницы принтера: ждёт форму входа и заполняет её. */
function fillKlipperLoginForm(username, password) {
  const deadline = Date.now() + 20000;
  const fill = (input, value) => {
    // Поле ведёт Vue: значение он увидит только через событие input
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const timer = setInterval(() => {
    const passwordInput = document.querySelector('form input[type="password"]');
    const form = passwordInput?.form;
    const usernameInput = form?.querySelector('input[type="text"], input:not([type])');
    if (usernameInput) {
      clearInterval(timer);
      fill(usernameInput, username);
      fill(passwordInput, password);
      setTimeout(() => form.querySelector('button[type="submit"]')?.click(), 300);
    } else if (Date.now() > deadline) {
      clearInterval(timer);
    }
  }, 500);
}

/** Действие с принтером выполняет главное окно: там список принтеров и все настройки. */
function sendPrinterTabAction(printerId, action, value) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('printer-tab-action', printerId, action, value);
  }
}

function addPrinterTab(printerData) {
  // Проверяем было ли окно создано заново (ПЕРЕД добавлением в Map)
  const wasWindowNull = !tabsWindow || tabsWindow.isDestroyed();

  const window = createTabsWindow();
  const isNewWindow = wasWindowNull; // Новое окно если раньше его не было

  // Adding printer tab

  // Сохраняем данные принтера
  printerTabs.set(printerData.id, printerData);

  // Отправляем данные в окно вкладок
  const sendData = () => {
    if (window && !window.isDestroyed()) {
      // Sending add-printer-tab event
      window.webContents.send('add-printer-tab', printerData);

      // Для Bambu Lab принтеров сразу отправляем данные
      if (printerData.type === 'bambu') {
        // Scheduling Bambu data send
        setTimeout(async () => {
          await sendBambuDataToInterface(printerData.id);
        }, 500); // Увеличил задержку до 500мс
      }
    }
  };

  // Если это новое окно (первый принтер) - ждем dom-ready
  if (isNewWindow) {
    // Waiting for dom-ready event
    window.webContents.once('dom-ready', () => {
      // DOM ready event fired
      setTimeout(sendData, 300); // Увеличил задержку до 300мс
    });
  } else {
    // Окно уже существует - отправляем сразу
    // Window already exists, sending data immediately
    setTimeout(sendData, 50); // Увеличил задержку до 50мс
  }
}

function focusPrinterTab(printerId) {
  if (tabsWindow && !tabsWindow.isDestroyed() && printerTabs.has(printerId)) {
    // Показываем окно если оно скрыто или свернуто
    if (!tabsWindow.isVisible()) {
      tabsWindow.show();
    }
    if (tabsWindow.isMinimized()) {
      tabsWindow.restore();
    }

    tabsWindow.webContents.send('focus-printer-tab', printerId);
    tabsWindow.focus();

    // Для Bambu Lab принтеров отправляем данные при фокусе
    const printerData = printerTabs.get(printerId);
    if (printerData && printerData.type === 'bambu') {
      setTimeout(async () => {
        await sendBambuDataToInterface(printerId);
      }, 100);
    }

    return true;
  }
  return false;
}

// ===== BAMBU LAB MQTT CONNECTION MANAGEMENT =====

/**
 * Test connection to Bambu Lab printer
 */
async function testBambuConnection(printerData) {
  try {
    console.log(`Testing Bambu Lab connection for: ${printerData.name}`);

    // Create adapter instance
    const adapter = new BambuLabAdapter(printerData);

    // Try to connect
    const success = await adapter.testConnection();

    if (success) {
      // Store the connection
      bambuConnections.set(printerData.id, adapter);

      // Setup message handler to send updates to renderer
      await adapter.setupRealtimeConnection();

      // Set up data update callback
      printerData.onDataUpdate = (updatedPrinter) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('bambu-printer-update', {
            id: printerData.id,
            data: updatedPrinter.data,
            status: adapter.getStatus(),
            lastUpdate: new Date().toISOString(),
          });
        }

        // Отправляем обновление в web-сервер
        const statusData = {
          state: adapter.getStatus(),
          stateText: adapter.getStateText(),
          progress: adapter.getProgress(),
          fileName: adapter.getFileName(),
          temps: adapter.getTemperatures(),
        };
        notifyWebServerPrinterUpdate(printerData.id, statusData);
        notifyWebServerPrinterStatus(printerData.id, statusData);
      };

      console.log(`✅ Bambu Lab connection successful for: ${printerData.name}`);
      return {
        success: true,
        protocol: adapter.usedProtocol,
        status: adapter.getStatus(),
        data: adapter.printerData,
      };
    }

    return { success: false, error: 'Connection failed' };
  } catch (error) {
    console.error(`❌ Bambu Lab connection error for ${printerData.name}:`, error.message);
    return {
      success: false,
      error: error.message,
    };
  }
}

/**
 * Close Bambu Lab connection
 */
async function closeBambuConnection(printerId) {
  if (bambuConnections.has(printerId)) {
    const adapter = bambuConnections.get(printerId);
    await adapter.closeConnection();
    bambuConnections.delete(printerId);
    console.log(`Closed Bambu Lab connection for printer: ${printerId}`);
  }
}

/**
 * Get Bambu Lab printer data
 */
async function getBambuPrinterData(printerId) {
  console.log('getBambuPrinterData called for printer:', printerId);

  if (!bambuConnections.has(printerId)) {
    console.log('No adapter found for printer:', printerId);
    return null;
  }

  const adapter = bambuConnections.get(printerId);
  console.log('Found adapter for printer:', printerId);
  console.log('Adapter printerData:', adapter.printerData);

  const result = {
    status: adapter.getStatus(),
    stateText: adapter.getStateText(),
    progress: adapter.getProgress(),
    fileName: adapter.getFileName(),
    temps: adapter.getTemperatures(),
    data: adapter.printerData,
    connectionType: 'MQTT',
    protocol: adapter.usedProtocol,
    hasCamera: adapter.hasCamera(),
    cameraStreamUrl: adapter.getCameraStreamUrl(),
    hmsErrors: adapter.getActiveHmsErrors(),
    printSpeed: adapter.getPrintSpeed(),
    fanStates: adapter.getFanStates(),
    isBambuJsSupported: adapter.isBambuJsSupported(),
  };

  console.log('Returning printer data:', result);
  return result;
}

/**
 * Request status update for Bambu printer
 */
function requestBambuStatus(printerId) {
  if (bambuConnections.has(printerId)) {
    const adapter = bambuConnections.get(printerId);
    adapter.requestStatus();
  }
}

// IPC handlers
ipcMain.handle('open-external', (event, url) => {
  try {
    shell.openExternal(url);
    return { success: true };
  } catch (error) {
    console.error('Error opening external URL:', error);
    return { success: false, error: error.message };
  }
});

function toPrinterTabData(printerData) {
  return {
    id: String(printerData.id),
    name: String(printerData.name),
    ip: String(printerData.ip),
    type: String(printerData.type || 'klipper'),
    port: String(printerData.port || '7125'),
    webPort: String(printerData.webPort || '80'),
    accessCode: printerData.accessCode ? String(printerData.accessCode) : undefined,
    serialNumber: printerData.serialNumber ? String(printerData.serialNumber) : undefined,
    // Данные авторизации для Klipper
    authUsername: printerData.authUsername ? String(printerData.authUsername) : undefined,
    authPassword: printerData.authPassword ? String(printerData.authPassword) : undefined,
    hasPlug: Boolean(printerData.tuyaDeviceId || printerData.haEntityId),
  };
}

ipcMain.handle('open-printer-window', (event, printerData) => {
  try {
    const sanitizedPrinterData = toPrinterTabData(printerData);

    console.log(
      'Opening printer tab for:',
      sanitizedPrinterData.name,
      'Type:',
      sanitizedPrinterData.type,
    );

    // Проверяем, существует ли уже вкладка
    if (printerTabs.has(sanitizedPrinterData.id)) {
      focusPrinterTab(sanitizedPrinterData.id);
    } else {
      addPrinterTab(sanitizedPrinterData);
    }

    return { success: true };
  } catch (error) {
    console.error('Error opening printer tab:', error);
    return { success: false, error: error.message };
  }
});

// Кнопки над интерфейсом принтера
ipcMain.on('printer-tab-action', (event, printerId, action) => {
  if (action !== 'power-status') showMainWindow();
  sendPrinterTabAction(printerId, action);
});

ipcMain.on('printer-power-state', (event, printerId, isOn) => {
  if (tabsWindow && !tabsWindow.isDestroyed()) {
    tabsWindow.webContents.send('printer-power-state', printerId, isOn);
  }
});

// Принтеры изменились: обновляем открытые вкладки, вкладки удалённых закрываем
ipcMain.on('sync-printer-tabs', (event, printers) => {
  if (!tabsWindow || tabsWindow.isDestroyed()) return;
  for (const [id, tab] of printerTabs) {
    const printer = printers.find((p) => String(p.id) === id);
    if (!printer) {
      tabsWindow.webContents.send('remove-printer-tab', id);
      continue;
    }
    const updated = toPrinterTabData(printer);
    if (JSON.stringify(updated) === JSON.stringify(tab)) continue;
    printerTabs.set(id, updated);
    tabsWindow.webContents.send('update-printer-tab', updated);
  }
});

ipcMain.handle('focus-printer-window', (event, printerId) => {
  return focusPrinterTab(String(printerId));
});

// ОБРАБОТЧИК ДЛЯ ЗАКРЫТИЯ ВКЛАДКИ ПРИНТЕРА
ipcMain.on('close-printer-tab', (event, printerId) => {
  console.log('Closing printer tab:', printerId);
  if (printerTabs.has(printerId)) {
    printerTabs.delete(printerId);
    console.log('Printer tab removed from map:', printerId);
  }
});

// ВОЗВРАТ НА ГЛАВНЫЙ ЭКРАН: окно принтера закрывается
ipcMain.on('focus-main-window', (event) => {
  console.log('Focusing main window...');
  showMainWindow();
  if (tabsWindow && !tabsWindow.isDestroyed()) tabsWindow.close();
});

ipcMain.handle('get-app-version', () => {
  return APP_VERSION;
});

// Storage handlers
ipcMain.handle('store-get', (event, key, defaultValue) => {
  return store.get(key, defaultValue);
});

ipcMain.handle('store-set', (event, key, value) => {
  store.set(key, value);
  return true;
});

// До версии 1.6.72 журналы лежали в файле настроек: переносим их один раз
function moveEventLogsFromStore() {
  if (!hasEventLog('statusHistory')) {
    const history = store.get('statusHistory');
    rewriteEventLog('statusHistory', Array.isArray(history) ? history : []);
    store.delete('statusHistory');
  }
  if (!hasEventLog('analyticsEvents')) {
    const { events, ...settings } = store.get('analytics') ?? {};
    rewriteEventLog('analyticsEvents', Array.isArray(events) ? events : []);
    if (events) store.set('analytics', settings);
  }
}

ipcMain.handle('event-log-read', (event, name) => {
  moveEventLogsFromStore();
  return readEventLog(name);
});
ipcMain.handle('event-log-append', (event, name, records) => appendEventLog(name, records));
ipcMain.handle('event-log-rewrite', (event, name, records) => rewriteEventLog(name, records));

// Migration handlers
ipcMain.handle('migrate-data', async () => {
  try {
    const result = await autoMigrate();
    store.reload();
    return result;
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('force-cleanup', async () => {
  try {
    const result = await forceCleanup();
    store.reload();
    rewriteEventLog('statusHistory', []);
    rewriteEventLog('analyticsEvents', []);
    return result;
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Data diagnostics handler
ipcMain.handle('diagnose-data', async () => {
  try {
    const issues = [];
    const data = {};

    // Check printers data
    const printers = store.get('printers', []);
    data.printers = printers;
    if (!Array.isArray(printers)) {
      issues.push('printers: not an array');
    } else {
      printers.forEach((printer, index) => {
        if (!printer.id || !printer.name || !printer.ip) {
          issues.push(`printer[${index}]: missing required fields`);
        }
      });
    }

    // Check analytics data
    const analytics = store.get('analytics');
    data.analytics = analytics;
    if (analytics && typeof analytics !== 'object') {
      issues.push('analytics: invalid format');
    }

    // Check data version
    const dataVersion = store.get('dataVersion');
    data.dataVersion = dataVersion;

    return {
      success: true,
      isValid: issues.length === 0,
      issues,
      data,
      summary: {
        printersCount: Array.isArray(printers) ? printers.length : 0,
        hasAnalytics: !!analytics,
        dataVersion: dataVersion || 'Unknown',
      },
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Encryption handlers for secure credential storage
ipcMain.handle('encrypt-data', (event, text) => {
  return encrypt(text);
});

ipcMain.handle('decrypt-data', (event, encryptedText) => {
  return decrypt(encryptedText);
});

// Network Scanner
ipcMain.handle('scan-network', async (event) => {
  const networkScanner = await import('./network-scanner.js');

  try {
    const foundPrinters = [];

    const result = await networkScanner.scanNetwork(
      // Progress callback
      (ip, current, total) => {
        event.sender.send('scan-progress', ip, current, total);
      },
      // Found printer callback
      (printer) => {
        foundPrinters.push(printer);
      },
    );

    return result;
  } catch (error) {
    console.error('Network scan error:', error);
    throw error;
  }
});

// ===== BAMBU LAB IPC HANDLERS =====

/**
 * Test Bambu Lab printer connection
 */
ipcMain.handle('test-bambu-connection', async (event, printerData) => {
  return await testBambuConnection(printerData);
});

/**
 * Close Bambu Lab printer connection
 */
ipcMain.handle('close-bambu-connection', async (event, printerId) => {
  await closeBambuConnection(printerId);
  return { success: true };
});

/**
 * Get Bambu Lab printer data
 */
ipcMain.handle('get-bambu-printer-data', async (event, printerId) => {
  return await getBambuPrinterData(printerId);
});

/**
 * Request status update for Bambu printer
 */
ipcMain.handle('request-bambu-status', (event, printerId) => {
  requestBambuStatus(printerId);
  return { success: true };
});

// ===== TUYA SMART PLUG IPC HANDLERS =====

/**
 * Setup Tuya Cloud API connection
 */
ipcMain.handle('setup-tuya', async (event, config) => {
  try {
    // Проверяем и нормализуем secret
    let secret = config.accessSecret;
    if (typeof secret !== 'string') {
      console.warn('[Tuya] Invalid secret type:', typeof secret, secret);
      return { success: false, error: 'Invalid secret format' };
    }

    // Очищаем secret от лишних символов
    secret = secret.trim();
    if (!secret) {
      return { success: false, error: 'Secret cannot be empty' };
    }

    const adapter = new TuyaAdapter({
      baseUrl: config.baseUrl,
      accessKey: config.accessId,
      secretKey: secret,
      debug: true,
    });

    const isConnected = await adapter.testConnection();

    if (isConnected) {
      globalTuyaAdapter = adapter;

      // Сохранить конфигурацию (зашифровать secret)
      const encryptedSecret = await encrypt(secret);
      store.set('tuyaConfig', {
        baseUrl: config.baseUrl,
        accessId: config.accessId,
        accessSecret: encryptedSecret,
      });

      return { success: true, message: 'Connected to Tuya Cloud API' };
    } else {
      return { success: false, error: 'Connection test failed' };
    }
  } catch (error) {
    console.error('[Tuya] Setup error:', error);
    return { success: false, error: error.message };
  }
});

/**
 * Get list of Tuya devices (smart plugs)
 */
ipcMain.handle('tuya-get-devices', async () => {
  if (!globalTuyaAdapter) {
    return { success: false, error: 'Tuya not configured' };
  }

  try {
    const devices = await globalTuyaAdapter.getDevices();

    // Фильтруем только розетки (switch)
    const switches = devices.filter(
      (d) =>
        d.category === 'cz' || // Socket
        d.category === 'pc' || // Power strip
        (d.product_name && d.product_name.toLowerCase().includes('socket')) ||
        (d.product_name && d.product_name.toLowerCase().includes('plug')),
    );

    return { success: true, devices: switches };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Link Tuya device to printer
 */
ipcMain.handle('tuya-link-device', async (event, printerId, deviceId, settings) => {
  try {
    tuyaConnections.set(printerId, {
      adapter: globalTuyaAdapter,
      deviceId: deviceId,
    });

    // Сохранить в настройках принтера
    const printers = store.get('printers', []);
    const printer = printers.find((p) => p.id === printerId);
    if (printer) {
      printer.tuyaDeviceId = deviceId;
      printer.autoShutdownEnabled = settings.autoShutdownEnabled || false;
      printer.autoShutdownDelay = settings.autoShutdownDelay || 5;
      printer.autoShutdownError = settings.autoShutdownError || false;
      printer.autoShutdownOverheat = settings.autoShutdownOverheat || false;
      store.set('printers', printers);
    }

    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Unlink Tuya device from printer
 */
ipcMain.handle('tuya-unlink-device', async (event, printerId) => {
  try {
    tuyaConnections.delete(printerId);

    // Удалить из настроек принтера
    const printers = store.get('printers', []);
    const printer = printers.find((p) => p.id === printerId);
    if (printer) {
      delete printer.tuyaDeviceId;
      delete printer.autoShutdownEnabled;
      delete printer.autoShutdownDelay;
      delete printer.autoShutdownError;
      delete printer.autoShutdownOverheat;
      store.set('printers', printers);
    }

    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Control Tuya device (turn on/off/get status)
 */
ipcMain.handle('tuya-control-device', async (event, printerId, action) => {
  const connection = tuyaConnections.get(printerId);

  if (!connection) {
    return { success: false, error: 'Device not linked' };
  }

  try {
    let result;

    switch (action) {
      case 'turn_on':
        result = await connection.adapter.turnOn(connection.deviceId);
        break;
      case 'turn_off':
        result = await connection.adapter.turnOff(connection.deviceId);
        break;
      case 'get_status':
        result = await connection.adapter.getDeviceStatus(connection.deviceId);
        break;
      case 'toggle':
        // Сначала получаем статус
        const isOn = await connection.adapter.isDeviceOn(connection.deviceId);
        if (isOn === null) {
          return { success: false, error: 'Failed to get device status' };
        }
        // Переключаем
        result = isOn
          ? await connection.adapter.turnOff(connection.deviceId)
          : await connection.adapter.turnOn(connection.deviceId);
        break;
      default:
        return { success: false, error: 'Unknown action' };
    }

    return result;
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Get energy statistics from Tuya device
 */
ipcMain.handle('tuya-get-energy-stats', async (event, printerId) => {
  const connection = tuyaConnections.get(printerId);

  if (!connection) {
    return { success: false, error: 'Device not linked' };
  }

  try {
    const stats = await connection.adapter.getEnergyStats(connection.deviceId);
    return stats;
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Get current Tuya device status for printer
 */
ipcMain.handle('tuya-get-device-status', async (event, printerId) => {
  const connection = tuyaConnections.get(printerId);

  if (!connection) {
    return { success: false, linked: false };
  }

  try {
    const isOn = await connection.adapter.isDeviceOn(connection.deviceId);
    return {
      success: true,
      linked: true,
      deviceId: connection.deviceId,
      isOn: isOn,
    };
  } catch (error) {
    return { success: false, error: error.message, linked: true };
  }
});

// ===== HOME ASSISTANT IPC HANDLERS =====

/**
 * Setup Home Assistant connection
 */
ipcMain.handle('setup-homeassistant', async (event, config) => {
  try {
    // Проверяем и нормализуем токен
    let token = config.token;
    if (typeof token !== 'string') {
      console.warn('[HomeAssistant] Invalid token type:', typeof token, token);
      return { success: false, error: 'Invalid token format' };
    }

    // Очищаем токен от лишних символов
    token = token.trim();
    if (!token) {
      return { success: false, error: 'Token cannot be empty' };
    }

    const adapter = new HomeAssistantAdapter({
      baseUrl: config.baseUrl,
      token: token,
      debug: true,
    });

    const isConnected = await adapter.testConnection();

    if (isConnected) {
      globalHomeAssistantAdapter = adapter;

      // Сохранить конфигурацию (зашифровать token)
      const encryptedToken = await encrypt(token);
      store.set('homeassistantConfig', {
        baseUrl: config.baseUrl,
        token: encryptedToken,
      });

      return { success: true, message: 'Connected to Home Assistant' };
    } else {
      return { success: false, error: 'Connection test failed' };
    }
  } catch (error) {
    console.error('[HomeAssistant] Setup error:', error);
    return { success: false, error: error.message };
  }
});

/**
 * Get list of Home Assistant switches
 */
ipcMain.handle('ha-get-switches', async () => {
  if (!globalHomeAssistantAdapter) {
    return { success: false, error: 'Home Assistant not configured or connection failed' };
  }

  try {
    const switches = await globalHomeAssistantAdapter.getSwitches();
    return { success: true, devices: switches };
  } catch (error) {
    console.error('[HomeAssistant] Get switches error:', error);
    return { success: false, error: error.message };
  }
});

/**
 * Control Home Assistant switch
 */
ipcMain.handle('ha-control-switch', async (event, printerId, action) => {
  if (!globalHomeAssistantAdapter) {
    return { success: false, error: 'Home Assistant not configured or connection failed' };
  }

  const printers = store.get('printers', []);
  const printer = printers.find((p) => p.id === printerId);

  if (!printer || !printer.haEntityId) {
    return { success: false, error: 'Device not linked' };
  }

  try {
    let result;

    switch (action) {
      case 'turn_on':
        result = await globalHomeAssistantAdapter.turnOn(printer.haEntityId);
        break;
      case 'turn_off':
        result = await globalHomeAssistantAdapter.turnOff(printer.haEntityId);
        break;
      case 'toggle':
        const isOn = await globalHomeAssistantAdapter.isDeviceOn(printer.haEntityId);
        result = isOn
          ? await globalHomeAssistantAdapter.turnOff(printer.haEntityId)
          : await globalHomeAssistantAdapter.turnOn(printer.haEntityId);
        break;
      default:
        return { success: false, error: 'Unknown action' };
    }

    return { success: true, result };
  } catch (error) {
    console.error('[HomeAssistant] Control switch error:', error);
    return { success: false, error: error.message };
  }
});

/**
 * Get Home Assistant switch status
 */
ipcMain.handle('ha-get-switch-status', async (event, printerId) => {
  if (!globalHomeAssistantAdapter) {
    return { success: false, error: 'Home Assistant not configured or connection failed' };
  }

  const printers = store.get('printers', []);
  const printer = printers.find((p) => p.id === printerId);

  if (!printer || !printer.haEntityId) {
    return { success: false, linked: false };
  }

  try {
    const isOn = await globalHomeAssistantAdapter.isDeviceOn(printer.haEntityId);
    return {
      success: true,
      linked: true,
      entityId: printer.haEntityId,
      isOn: isOn,
    };
  } catch (error) {
    console.error('[HomeAssistant] Get switch status error:', error);
    return { success: false, error: error.message, linked: true };
  }
});

/**
 * Link Home Assistant entity to printer
 */
ipcMain.handle('ha-link-device', async (event, printerId, entityId, settings) => {
  try {
    // Сохранить в настройках принтера
    const printers = store.get('printers', []);
    const printer = printers.find((p) => p.id === printerId);
    if (printer) {
      printer.haEntityId = entityId;
      printer.autoShutdownEnabled = settings.autoShutdownEnabled || false;
      printer.autoShutdownDelay = settings.autoShutdownDelay || 5;
      printer.autoShutdownError = settings.autoShutdownError || false;
      printer.autoShutdownOverheat = settings.autoShutdownOverheat || false;
      store.set('printers', printers);
    }

    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Unlink Home Assistant entity from printer
 */
ipcMain.handle('ha-unlink-device', async (event, printerId) => {
  try {
    // Удалить из настроек принтера
    const printers = store.get('printers', []);
    const printer = printers.find((p) => p.id === printerId);
    if (printer) {
      delete printer.haEntityId;
      delete printer.autoShutdownEnabled;
      delete printer.autoShutdownDelay;
      delete printer.autoShutdownError;
      delete printer.autoShutdownOverheat;
      store.set('printers', printers);
    }

    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Reconnect to Home Assistant
 */
ipcMain.handle('ha-reconnect', async () => {
  return await reconnectHomeAssistant();
});

/**
 * Reconnect to Home Assistant function
 */
async function reconnectHomeAssistant() {
  const haConfig = store.get('homeassistantConfig');
  if (haConfig && haConfig.baseUrl && haConfig.token) {
    try {
      // Проверяем тип токена
      if (typeof haConfig.token !== 'string') {
        console.warn('[HomeAssistant] Invalid token type for reconnection:', typeof haConfig.token);
        store.delete('homeassistantConfig');
        return { success: false, error: 'Invalid token format' };
      }

      const decryptedToken = await decrypt(haConfig.token);
      if (!decryptedToken || typeof decryptedToken !== 'string') {
        throw new Error('Failed to decrypt Home Assistant token');
      }

      globalHomeAssistantAdapter = new HomeAssistantAdapter({
        baseUrl: haConfig.baseUrl,
        token: decryptedToken,
        debug: process.argv.includes('--dev'),
      });

      const isConnected = await globalHomeAssistantAdapter.testConnection();
      if (isConnected) {
        console.log('[HomeAssistant] ✅ Reconnected successfully');
        return { success: true, message: 'Reconnected to Home Assistant' };
      } else {
        console.log('[HomeAssistant] ❌ Reconnection failed');
        globalHomeAssistantAdapter = null;
        return { success: false, error: 'Connection test failed' };
      }
    } catch (error) {
      console.error('[HomeAssistant] Reconnection error:', error);
      globalHomeAssistantAdapter = null;
      return { success: false, error: error.message };
    }
  } else {
    return { success: false, error: 'No Home Assistant configuration found' };
  }
}

// ===== TUYA AUTOMATION FUNCTIONS =====

// Map для хранения таймеров отключения
const shutdownTimers = new Map();

/**
 * Обработка завершения печати - автоматическое отключение
 * @param {string} printerId - ID принтера
 * @param {string} printerName - Имя принтера
 */
async function handlePrintComplete(printerId, printerName) {
  // Получить настройки принтера
  const printers = store.get('printers', []);
  const printer = printers.find((p) => p.id === printerId);

  if (!printer || !printer.autoShutdownEnabled) {
    console.log(`[SmartPlug] Auto-shutdown not enabled for printer ${printerId}`);
    return;
  }

  // Проверить, есть ли подключение (Tuya или HA)
  const tuyaConnection = tuyaConnections.get(printerId);
  const hasHA = printer.haEntityId && globalHomeAssistantAdapter;

  if (!tuyaConnection && !hasHA) {
    console.log(`[SmartPlug] No connection for printer ${printerId}`);
    return;
  }

  const delay = (printer.autoShutdownDelay || 5) * 60 * 1000; // минуты в мс
  const plugType = tuyaConnection ? 'Tuya' : 'Home Assistant';

  console.log(
    `[SmartPlug] ⏲️ Scheduling shutdown for printer ${printerName} (${printerId}) via ${plugType} in ${delay / 60000} minutes`,
  );

  // Отменить предыдущий таймер, если есть
  if (shutdownTimers.has(printerId)) {
    clearTimeout(shutdownTimers.get(printerId));
  }

  // Установить новый таймер
  const timer = setTimeout(async () => {
    try {
      console.log(
        `[SmartPlug] 🔌 Executing auto-shutdown for printer ${printerName} (${printerId})`,
      );

      let result;

      // Выбираем правильный адаптер
      if (tuyaConnection) {
        result = await tuyaConnection.adapter.turnOff(tuyaConnection.deviceId);
      } else if (hasHA) {
        result = await globalHomeAssistantAdapter.turnOff(printer.haEntityId);
      }

      if (result && result.success) {
        console.log(
          `[SmartPlug] ✅ Printer ${printerName} (${printerId}) powered off automatically via ${plugType}`,
        );

        // Отправить уведомление в renderer
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('printer-powered-off', {
            printerId: printerId,
            printerName: printerName,
            reason: 'auto_shutdown_after_complete',
          });
        }
      } else {
        console.error(
          `[SmartPlug] ❌ Failed to auto-shutdown printer ${printerId}: ${result?.error || 'Unknown error'}`,
        );
      }
    } catch (error) {
      console.error(`[SmartPlug] ❌ Exception during auto-shutdown for ${printerId}:`, error);
    } finally {
      shutdownTimers.delete(printerId);
    }
  }, delay);

  shutdownTimers.set(printerId, timer);
}

/**
 * Обработка ошибки печати - автоматическое отключение
 * @param {string} printerId - ID принтера
 * @param {string} printerName - Имя принтера
 */
async function handlePrintError(printerId, printerName) {
  // Получить настройки принтера
  const printers = store.get('printers', []);
  const printer = printers.find((p) => p.id === printerId);

  if (!printer || !printer.autoShutdownError) {
    console.log(`[SmartPlug] Auto-shutdown on error not enabled for printer ${printerId}`);
    return;
  }

  const tuyaConnection = tuyaConnections.get(printerId);
  const hasHA = printer.haEntityId && globalHomeAssistantAdapter;

  if (!tuyaConnection && !hasHA) return;

  const plugType = tuyaConnection ? 'Tuya' : 'Home Assistant';
  console.log(
    `[SmartPlug] ⚠️ Print error detected for ${printerName} (${printerId}), executing auto-shutdown via ${plugType}`,
  );

  try {
    let result;

    if (tuyaConnection) {
      result = await tuyaConnection.adapter.turnOff(tuyaConnection.deviceId);
    } else if (hasHA) {
      result = await globalHomeAssistantAdapter.turnOff(printer.haEntityId);
    }

    if (result && result.success) {
      console.log(`[SmartPlug] ✅ Printer ${printerName} powered off after error via ${plugType}`);

      // Отправить уведомление
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('printer-powered-off', {
          printerId: printerId,
          printerName: printerName,
          reason: 'auto_shutdown_after_error',
        });
      }
    }
  } catch (error) {
    console.error(`[SmartPlug] Failed to auto-shutdown printer ${printerId} after error:`, error);
  }
}

/**
 * Защита от перегрева - аварийное отключение
 * @param {string} printerId - ID принтера
 * @param {string} printerName - Имя принтера
 * @param {number} temperature - Температура MCU
 */
async function handleOverheat(printerId, printerName, temperature) {
  // Получить настройки принтера
  const printers = store.get('printers', []);
  const printer = printers.find((p) => p.id === printerId);

  if (!printer || !printer.autoShutdownOverheat) {
    console.log(`[SmartPlug] Overheat protection not enabled for printer ${printerId}`);
    return;
  }

  const tuyaConnection = tuyaConnections.get(printerId);
  const hasHA = printer.haEntityId && globalHomeAssistantAdapter;

  if (!tuyaConnection && !hasHA) return;

  // Критический порог
  const CRITICAL_TEMP = 70;

  if (temperature > CRITICAL_TEMP) {
    const plugType = tuyaConnection ? 'Tuya' : 'Home Assistant';
    console.error(
      `[SmartPlug] 🔥 CRITICAL: Printer ${printerName} (${printerId}) overheating! (${temperature}°C)`,
    );

    try {
      // Немедленно выключить питание
      let result;

      if (tuyaConnection) {
        result = await tuyaConnection.adapter.turnOff(tuyaConnection.deviceId);
      } else if (hasHA) {
        result = await globalHomeAssistantAdapter.turnOff(printer.haEntityId);
      }

      if (result && result.success) {
        console.log(
          `[SmartPlug] ✅ Emergency shutdown: Printer ${printerName} powered off via ${plugType}`,
        );

        // Отправить критическое уведомление
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('printer-emergency-shutdown', {
            printerId: printerId,
            printerName: printerName,
            temperature: temperature,
            reason: 'overheat',
          });
        }
      } else {
        console.error(
          `[SmartPlug] ❌ Failed to emergency shutdown: ${result?.error || 'Unknown error'}`,
        );
      }
    } catch (error) {
      console.error(`[SmartPlug] Exception during emergency shutdown for ${printerId}:`, error);
    }
  }
}

/**
 * Отменить запланированное отключение
 * @param {string} printerId - ID принтера
 */
function cancelScheduledShutdown(printerId) {
  if (shutdownTimers.has(printerId)) {
    clearTimeout(shutdownTimers.get(printerId));
    shutdownTimers.delete(printerId);
    console.log(`[Tuya] ⏹️ Cancelled scheduled shutdown for printer ${printerId}`);
  }
}

// Экспортируем функции для использования в других частях кода
// (Например, при обработке статуса принтера)
global.tuyaHandlePrintComplete = handlePrintComplete;
global.tuyaHandlePrintError = handlePrintError;
global.tuyaHandleOverheat = handleOverheat;
global.tuyaCancelShutdown = cancelScheduledShutdown;

// Menu events
ipcMain.on('show-telegram-help', () => {
  // Отправляем сообщение в renderer для открытия модального окна
  if (mainWindow) {
    // Clear cache before opening modal
    mainWindow.webContents.clearCache();
    mainWindow.webContents.send('show-telegram-help-modal');
  }
});

ipcMain.on('show-bambu-help', () => {
  // Отправляем сообщение в renderer для открытия модального окна
  if (mainWindow) {
    // Отправляем событие без очистки кеша (clearCache не существует в новых версиях)
    mainWindow.webContents.send('show-bambu-help-modal');
  }
});

// Bambu Lab interface data handlers
ipcMain.on('bambu-interface-ready', async (event, printerId) => {
  console.log('Bambu Lab interface ready for printer:', printerId);
  // Отправляем начальные данные
  await sendBambuDataToInterface(printerId);
});

ipcMain.on('request-bambu-data', async (event, printerId) => {
  console.log('Bambu data requested for printer:', printerId);
  await sendBambuDataToInterface(printerId);
});

async function sendBambuDataToInterface(printerId) {
  if (!tabsWindow || tabsWindow.isDestroyed()) {
    console.log('Tabs window not available for printer:', printerId);
    return;
  }

  console.log('Sending Bambu data to interface for printer:', printerId);

  try {
    // Получаем данные напрямую из адаптера MQTT
    const adapter = bambuConnections.get(printerId);
    if (adapter) {
      const printerData = await adapter.getPrinterData();
      console.log('Got printer data from adapter:', printerData);

      // Добавляем информацию о камере
      printerData.hasCamera = adapter.hasCamera();
      printerData.cameraStreamUrl = adapter.getCameraStreamUrl();

      // Добавляем недостающие данные для интерфейса Bambu
      printerData.fanStates = adapter.getFanStates();
      printerData.printSpeed = adapter.getPrintSpeed();
      printerData.hmsErrors = adapter.getActiveHmsErrors();
      printerData.isBambuJsSupported = adapter.isBambuJsSupported();

      // Camera data and additional data added to printer data

      // Отправляем данные в окно вкладок
      if (tabsWindow && !tabsWindow.isDestroyed()) {
        tabsWindow.webContents.send('bambu-data-update', printerId, printerData);
        // Data sent to tabs window
      }
    } else {
      // No MQTT adapter found
      // Отправляем сообщение об отсутствии данных
      if (tabsWindow && !tabsWindow.isDestroyed()) {
        tabsWindow.webContents.send('bambu-data-update', printerId, {
          status: 'offline',
          name: 'Unknown Printer',
          ip: t('bambu_ui_unknown'),
          progress: 0,
          fileName: t('bambu_ui_no_file'),
          temps: { nozzle: 0, bed: 0, chamber: 0, nozzle_target: 0, bed_target: 0 },
        });
      }
    }
  } catch (error) {
    console.error('Error getting printer data for interface:', error);
    // Отправляем сообщение об ошибке
    if (tabsWindow && !tabsWindow.isDestroyed()) {
      tabsWindow.webContents.send('bambu-data-update', printerId, {
        status: 'error',
        name: 'Error',
        ip: t('bambu_ui_unknown'),
        progress: 0,
        fileName: t('bambu_ui_no_file'),
        temps: { nozzle: 0, bed: 0, chamber: 0, nozzle_target: 0, bed_target: 0 },
      });
    }
  }
}

// Обработчик для пересылки данных Bambu Lab в окно вкладок
ipcMain.on('send-bambu-data', (event, printerId, data) => {
  if (tabsWindow && !tabsWindow.isDestroyed()) {
    console.log('Sending Bambu data to tabs window for printer:', printerId);
    tabsWindow.webContents.send('bambu-data-update', printerId, data);
  }
});

// ===== BAMBU LAB CAMERA MANAGEMENT =====

const cameraIntervals = new Map(); // printerId -> interval

// Функция sendCameraLog удалена для продакшена

// Хранилище CameraController для каждого принтера
const cameraControllers = new Map(); // printerId -> CameraController

/**
 * Загрузка изображения с камеры Bambu Lab через bambu-js библиотеку
 */
async function fetchBambuCamera(ip, accessCode, model = 'P1S') {
  // Сначала проверяем, поддерживает ли bambu-js эту модель
  try {
    const { isSupportedModel } = await import('bambu-js');

    if (!isSupportedModel(model)) {
      console.log(`[CAMERA] Model ${model} not supported by bambu-js, trying HTTP fallback`);
      throw new Error(`Model ${model} not supported by bambu-js`);
    }

    console.log(`[CAMERA] Model ${model} supported by bambu-js, attempting connection...`);
  } catch (error) {
    console.log(`[CAMERA] Error checking model support: ${error.message}`);
    // Продолжаем с HTTP fallback
  }

  // Сначала пробуем bambu-js (TCP метод)
  try {
    console.log(`[CAMERA] Attempting bambu-js method from ${ip} (model: ${model})`);

    // Динамический импорт bambu-js как ES модуль
    const { CameraController } = await import('bambu-js');
    console.log('[CAMERA] bambu-js imported successfully');

    // Создаем camera controller
    const camera = CameraController.create({
      model: model,
      host: ip,
      accessCode: accessCode,
      options: {
        connectionTimeout: 5000, // Уменьшил timeout
        maxFrameSize: 2 * 1024 * 1024, // 2MB
      },
    });
    console.log('[CAMERA] Camera controller created');

    // Захватываем кадр
    const frame = await camera.captureFrame();
    console.log(`[CAMERA] bambu-js success: ${frame.size} bytes, frame #${frame.frameNumber}`);

    // Конвертируем Buffer в base64 Data URL
    const base64 = frame.imageData.toString('base64');
    const dataUrl = `data:image/jpeg;base64,${base64}`;

    return dataUrl;
  } catch (error) {
    console.log(`[CAMERA] bambu-js failed: ${error.message}`);

    // Если bambu-js не работает, пробуем HTTP метод
    try {
      console.log(`[CAMERA] Trying HTTP method for ${ip}`);

      // Пробуем разные HTTP URL для камеры
      const urls = [
        `http://${ip}:8080/?action=stream`,
        `http://${ip}:8080/stream`,
        `http://${ip}:8080/cam.jpg`,
        `http://${ip}:8080/jpeg`,
        `http://${ip}/cgi-bin/mjpg/video.cgi?channel=0&subtype=1`,
        `http://${ip}/cam.jpg`,
      ];

      for (const url of urls) {
        try {
          console.log(`[CAMERA] Trying HTTP URL: ${url}`);

          const response = await new Promise((resolve, reject) => {
            const client = url.startsWith('https') ? https : http;
            const req = client.get(
              url,
              {
                timeout: 3000,
                headers: {
                  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                },
              },
              resolve,
            );

            req.on('error', reject);
            req.setTimeout(3000, () => reject(new Error('Timeout')));
          });

          if (response.statusCode === 200) {
            console.log(`[CAMERA] HTTP success on: ${url}`);

            // Получаем изображение
            const chunks = [];
            response.on('data', (chunk) => chunks.push(chunk));

            await new Promise((resolve, reject) => {
              response.on('end', resolve);
              response.on('error', reject);
              setTimeout(() => reject(new Error('Timeout')), 5000);
            });

            const buffer = Buffer.concat(chunks);
            const base64 = buffer.toString('base64');
            const dataUrl = `data:image/jpeg;base64,${base64}`;

            console.log(`[CAMERA] HTTP image converted, size: ${buffer.length} bytes`);
            return dataUrl;
          }
        } catch (httpError) {
          console.log(`[CAMERA] HTTP failed for ${url}: ${httpError.message}`);
          continue;
        }
      }

      throw new Error('All HTTP methods failed');
    } catch (httpError) {
      console.log(`[CAMERA] HTTP method failed: ${httpError.message}`);

      // Если и HTTP не работает, возвращаем null
      console.log('[CAMERA] All camera methods failed');
      return null;
    }
  }
}

/**
 * Запуск периодической загрузки камеры для принтера
 */
function startCameraUpdates(printerId) {
  // Останавливаем существующий интервал если есть
  stopCameraUpdates(printerId);

  const printerData = printerTabs.get(printerId);

  if (!printerData) {
    console.error('[CAMERA] No printer data found for ID:', printerId);
    return;
  }

  if (printerData.type !== 'bambu') {
    console.error('[CAMERA] Not a Bambu printer, type:', printerData.type);
    return;
  }

  const cleanIp = printerData.ip.split(':')[0];
  const accessCode = printerData.accessCode;

  if (!accessCode) {
    console.error('[CAMERA] No access code for printer:', printerId);
    return;
  }

  // Определяем модель для bambu-js (поддерживаются только P1S и H2D)
  let model = 'P1S'; // По умолчанию

  // Сначала пытаемся получить реальную модель из MQTT данных
  const realModel = printerData.info?.machine_type || printerData.info?.model || '';
  const printerName = printerData.name || '';

  console.log(`[CAMERA] Real model from MQTT: "${realModel}", Printer name: "${printerName}"`);

  if (realModel) {
    // Используем реальную модель из MQTT
    const modelLower = realModel.toLowerCase();
    if (modelLower.includes('h2d')) {
      model = 'H2D';
    } else if (modelLower.includes('p1s')) {
      model = 'P1S';
    } else {
      // Для неподдерживаемых моделей используем P1S как fallback
      model = 'P1S';
    }
    console.log(`[CAMERA] Using real MQTT model: ${model} (from: ${realModel})`);
  } else {
    // Fallback: пытаемся определить по названию принтера
    const nameLower = printerName.toLowerCase();
    if (nameLower.includes('h2d')) {
      model = 'H2D';
    } else if (nameLower.includes('p1s')) {
      model = 'P1S';
    } else {
      // Для всех остальных моделей (X1C, A1, etc.) используем P1S как fallback
      model = 'P1S';
    }
    console.log(`[CAMERA] Using guessed model: ${model} (from name: ${printerName})`);
  }

  // Загружаем камеру каждые 3 секунды (чтобы не нагружать принтер)
  const interval = setInterval(async () => {
    const imageDataUrl = await fetchBambuCamera(cleanIp, accessCode, model);

    if (imageDataUrl && tabsWindow && !tabsWindow.isDestroyed()) {
      tabsWindow.webContents.send('bambu-camera-update', printerId, imageDataUrl);
    }
  }, 3000);

  cameraIntervals.set(printerId, interval);

  // Первая загрузка сразу
  (async () => {
    const imageDataUrl = await fetchBambuCamera(cleanIp, accessCode, model);
    if (imageDataUrl && tabsWindow && !tabsWindow.isDestroyed()) {
      tabsWindow.webContents.send('bambu-camera-update', printerId, imageDataUrl);
    }
  })();
}

/**
 * Остановка загрузки камеры
 */
function stopCameraUpdates(printerId) {
  if (cameraIntervals.has(printerId)) {
    clearInterval(cameraIntervals.get(printerId));
    cameraIntervals.delete(printerId);
    console.log('[CAMERA] Stopped camera updates for:', printerId);
  }
}

// IPC обработчик для запуска камеры
ipcMain.on('start-camera-updates', (event, printerId) => {
  console.log('[CAMERA IPC] ============================================');
  console.log('[CAMERA IPC] Start camera updates requested for:', printerId);
  console.log('[CAMERA IPC] printerTabs has this ID?:', printerTabs.has(printerId));
  console.log('[CAMERA IPC] Available printer IDs:', Array.from(printerTabs.keys()));
  startCameraUpdates(printerId);
});

ipcMain.on('stop-camera-updates', (event, printerId) => {
  console.log('[CAMERA IPC] Stop camera updates requested for:', printerId);
  stopCameraUpdates(printerId);
});

// IPC обработчик для управления Bambu Lab принтером
ipcMain.on('bambu-control', async (event, printerId, action, data = {}) => {
  console.log(
    '[BAMBU CONTROL] Command received:',
    action,
    'for printer:',
    printerId,
    'data:',
    data,
  );

  const adapter = bambuConnections.get(printerId);
  if (!adapter) {
    console.error('[BAMBU CONTROL] No adapter found for printer:', printerId);
    return;
  }

  try {
    switch (action) {
      case 'pause':
        console.log('[BAMBU CONTROL] Pausing print...');
        await adapter.pausePrint();
        break;
      case 'resume':
        console.log('[BAMBU CONTROL] Resuming print...');
        await adapter.resumePrint();
        break;
      case 'stop':
        console.log('[BAMBU CONTROL] Stopping print...');
        await adapter.stopPrint();
        break;
      case 'led_on':
        console.log('[BAMBU CONTROL] Turning LED on...');
        await adapter.setCameraLed(true);
        break;
      case 'led_off':
        console.log('[BAMBU CONTROL] Turning LED off...');
        await adapter.setCameraLed(false);
        break;
      case 'speed_1':
        console.log('[BAMBU CONTROL] Setting speed to 1 (silent)...');
        await adapter.setPrintSpeed(1);
        break;
      case 'speed_2':
        console.log('[BAMBU CONTROL] Setting speed to 2 (normal)...');
        await adapter.setPrintSpeed(2);
        break;
      case 'speed_3':
        console.log('[BAMBU CONTROL] Setting speed to 3 (sport)...');
        await adapter.setPrintSpeed(3);
        break;
      case 'speed_4':
        console.log('[BAMBU CONTROL] Setting speed to 4 (ludicrous)...');
        await adapter.setPrintSpeed(4);
        break;
      case 'set_nozzle_temp':
        console.log('[BAMBU CONTROL] Setting nozzle temperature...');
        const nozzleTemp = data.temperature;
        if (nozzleTemp !== undefined) {
          await adapter.setNozzleTemperature(nozzleTemp);
        }
        break;
      case 'set_bed_temp':
        console.log('[BAMBU CONTROL] Setting bed temperature...');
        const bedTemp = data.temperature;
        if (bedTemp !== undefined) {
          await adapter.setBedTemperature(bedTemp);
        }
        break;
      case 'set_fan_speed':
        console.log('[BAMBU CONTROL] Setting fan speed...');
        const fanType = data.fanType;
        const fanSpeed = data.speed;
        if (fanType && fanSpeed !== undefined) {
          await adapter.setFanSpeed(fanType, fanSpeed);
        }
        break;
      default:
        console.error('[BAMBU CONTROL] Unknown action:', action);
    }

    console.log('[BAMBU CONTROL] Command executed successfully:', action);
  } catch (error) {
    console.error('[BAMBU CONTROL] Error executing command:', action, error.message);
  }
});

// IPC обработчик для загрузки файлов на Bambu Lab принтер
ipcMain.handle('bambu-upload-file', async (event, printerId, file) => {
  console.log('[BAMBU UPLOAD] File upload requested for printer:', printerId);

  const adapter = bambuConnections.get(printerId);
  if (!adapter) {
    console.error('[BAMBU UPLOAD] No adapter found for printer:', printerId);
    return { success: false, error: 'Printer adapter not found' };
  }

  try {
    const result = await adapter.uploadFile(file);
    if (result) {
      console.log('[BAMBU UPLOAD] ✅ File uploaded successfully');
      return { success: true };
    } else {
      console.error('[BAMBU UPLOAD] ❌ File upload failed');
      return { success: false, error: 'File upload failed' };
    }
  } catch (error) {
    console.error('[BAMBU UPLOAD] ❌ Error uploading file:', error.message);
    return { success: false, error: error.message };
  }
});

// IPC обработчик для запуска печати на Bambu Lab принтере
ipcMain.handle('bambu-start-print', async (event, printerId, fileName) => {
  console.log('[BAMBU PRINT] Print start requested for printer:', printerId);

  const adapter = bambuConnections.get(printerId);
  if (!adapter) {
    console.error('[BAMBU PRINT] No adapter found for printer:', printerId);
    return { success: false, error: 'Printer adapter not found' };
  }

  try {
    const result = await adapter.startPrint(fileName);
    if (result) {
      console.log('[BAMBU PRINT] ✅ Print started successfully');
      return { success: true };
    } else {
      console.error('[BAMBU PRINT] ❌ Print start failed');
      return { success: false, error: 'Print start failed' };
    }
  } catch (error) {
    console.error('[BAMBU PRINT] ❌ Error starting print:', error.message);
    return { success: false, error: error.message };
  }
});

// IPC Handlers for diagnostics
ipcMain.handle('diagnostics-track-printer-added', (event, printerType) => {
  reporter.trackPrinterAdded(printerType);
});

ipcMain.handle('diagnostics-update-printers', (event, printers) => {
  reporter.updatePrintersCount(printers);
  reporter.updateSmartPlugsStats(printers);
});

ipcMain.handle('diagnostics-track-feature', (event, featureName) => {
  reporter.trackFeatureUsage(featureName);
});

ipcMain.handle('diagnostics-track-analytics-view', () => {
  reporter.trackAnalyticsView();
});

ipcMain.handle('diagnostics-track-export', (event, format) => {
  reporter.trackExport(format);
});

// === НОВЫЕ IPC ОБРАБОТЧИКИ АНАЛИТИКИ v1.5.36 ===

ipcMain.handle('diagnostics-track-smartplug-config', (event, type, configured) => {
  reporter.trackSmartPlugConfig(type, configured);
});

ipcMain.handle('diagnostics-update-smartplugs-stats', (event, printers) => {
  reporter.updateSmartPlugsStats(printers);
});

ipcMain.handle('diagnostics-track-batch-add', (event, count) => {
  reporter.trackBatchAdd(count);
});

ipcMain.handle('diagnostics-track-network-scan', () => {
  reporter.trackNetworkScan();
});

ipcMain.handle('diagnostics-track-print-event', (event, eventType) => {
  reporter.trackPrintEvent(eventType);
});

ipcMain.handle('diagnostics-update-temperatures', (event, data) => {
  reporter.updateTemperatures(data);
});

ipcMain.handle('diagnostics-track-manual-plug-toggle', () => {
  reporter.trackManualPlugToggle();
});

ipcMain.handle('diagnostics-track-webserver-start', (event, port) => {
  reporter.trackWebServerStart(port);
});

ipcMain.handle('diagnostics-track-analytics-open', () => {
  reporter.trackAnalyticsOpen();
});

ipcMain.handle('diagnostics-track-help-page-open', () => {
  reporter.trackHelpPageOpen();
});

ipcMain.handle('diagnostics-force-sync', async () => {
  await reporter.sync(true); // force = true
  return { success: true };
});

ipcMain.handle('diagnostics-set-theme', (event, theme) => {
  reporter.setCurrentTheme(theme);
});

ipcMain.handle('diagnostics-set-webserver', (event, enabled) => {
  reporter.setWebServerEnabled(enabled);
});

// ===== WEB SERVER MANAGEMENT =====

/**
 * Запустить web-сервер
 */
ipcMain.handle('start-web-server', async (event, port) => {
  try {
    if (webServer.isRunning) {
      return {
        success: true,
        message: t('web_server_running'),
        info: webServer.getInfo(),
      };
    }

    const result = await webServer.start(port || 8000);
    isWebServerEnabled = true;
    store.set('webServerEnabled', true);
    store.set('webServerPort', port || 8000);

    // Обновляем статус в телеметрии
    reporter.setWebServerEnabled(true);

    console.log(`[WebServer] ✅ Запущен на порту ${result.port}`);

    // Отправляем обновление в renderer
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('web-server-status', webServer.getInfo());
    }

    return {
      success: true,
      message: t('web_server_started', { url: `http://localhost:${result.port}` }),
      info: webServer.getInfo(),
    };
  } catch (error) {
    console.error('[WebServer] Ошибка запуска:', error);
    return {
      success: false,
      error: error.message,
    };
  }
});

/**
 * Остановить web-сервер
 */
ipcMain.handle('stop-web-server', async () => {
  try {
    await webServer.stop();
    isWebServerEnabled = false;
    store.set('webServerEnabled', false);

    // Обновляем статус в телеметрии
    reporter.setWebServerEnabled(false);

    // Отправляем обновление в renderer
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('web-server-status', webServer.getInfo());
    }

    return {
      success: true,
      message: t('web_server_stopped'),
    };
  } catch (error) {
    console.error('[WebServer] Ошибка остановки:', error);
    return {
      success: false,
      error: error.message,
    };
  }
});

/**
 * Получить информацию о web-сервере
 */
ipcMain.handle('get-web-server-info', () => {
  return webServer.getInfo();
});

/**
 * Открыть web-интерфейс в браузере
 */
ipcMain.handle('open-web-interface', () => {
  const info = webServer.getInfo();
  if (info.isRunning && info.url) {
    shell.openExternal(info.url);
    return { success: true };
  }
  return { success: false, error: t('web_server_not_running') };
});

/**
 * Открыть внешнюю ссылку в браузере
 */
ipcMain.handle('open-external-link', (event, url) => {
  try {
    shell.openExternal(url);
    return { success: true };
  } catch (error) {
    console.error('[IPC] Error opening external link:', error);
    return { success: false, error: error.message };
  }
});

/**
 * Получить сетевые интерфейсы хоста
 */
ipcMain.handle('get-network-interfaces', () => {
  const interfaces = os.networkInterfaces();
  const addresses = [];

  Object.keys(interfaces).forEach((name) => {
    interfaces[name].forEach((iface) => {
      // Только IPv4, не внутренние
      if (iface.family === 'IPv4' && !iface.internal) {
        addresses.push({
          name: name,
          address: iface.address,
        });
      }
    });
  });

  return addresses;
});

// Отправка обновлений принтеров в web-сервер
function notifyWebServerPrinterUpdate(printerId, data) {
  // Сохраняем данные в структурированный кэш
  const wasUpdated = structuredManager.updatePrinterData(printerId, data);

  // Рассылаем через WebSocket только если данные обновились
  if (webServer.isRunning && wasUpdated) {
    webServer.broadcastPrinterUpdate(printerId, data);
  }
}

function notifyWebServerPrinterStatus(printerId, status) {
  if (webServer.isRunning) {
    webServer.broadcastPrinterStatus(printerId, status);
  }
}

/**
 * IPC handler для обновления данных принтера из renderer
 */
ipcMain.handle('update-printer-data', (event, printerId, data) => {
  try {
    // Сохраняем данные и отправляем в web-сервер
    notifyWebServerPrinterUpdate(printerId, data);
    notifyWebServerPrinterStatus(printerId, data);

    return { success: true };
  } catch (error) {
    console.error('[IPC] Error updating printer data:', error);
    return { success: false, error: error.message };
  }
});

// ===== UPDATE CHECKER =====

/**
 * IPC handler для проверки обновлений
 */
ipcMain.handle('check-for-updates', async () => {
  return checkForUpdates(APP_VERSION);
});

/**
 * IPC handler для открытия страницы релиза
 */
ipcMain.handle('open-release-page', async (event, url) => {
  shell.openExternal(url);
});

// App events
app.whenReady().then(async () => {
  // Выполняем миграцию данных перед инициализацией
  await performStartupMigration();


  await reporter.initialize();
  reporter.trackSession();

  initLanguages();
  createMainWindow();

  // Автозапуск web-сервера если был включен ранее
  const webServerEnabled = store.get('webServerEnabled', false);
  if (webServerEnabled) {
    const webServerPort = store.get('webServerPort', 8000);
    try {
      await webServer.start(webServerPort);
      isWebServerEnabled = true;
      reporter.setWebServerEnabled(true); // Обновляем телеметрию
      console.log(`[WebServer] ✅ Автозапуск на порту ${webServerPort}`);
    } catch (error) {
      console.error('[WebServer] Ошибка автозапуска:', error);
    }
  }

  // Инициализация Tuya адаптера
  const tuyaConfig = store.get('tuyaConfig');
  if (tuyaConfig && tuyaConfig.accessId && tuyaConfig.accessSecret) {
    try {
      // Проверяем тип secret
      if (typeof tuyaConfig.accessSecret !== 'string') {
        console.warn('[Tuya] Invalid secret type:', typeof tuyaConfig.accessSecret);
        store.delete('tuyaConfig');
        return;
      }

      const decryptedSecret = await decrypt(tuyaConfig.accessSecret);
      if (!decryptedSecret || typeof decryptedSecret !== 'string') {
        console.warn('[Tuya] Failed to decrypt secret or invalid result type');
        store.delete('tuyaConfig');
        return;
      }

      globalTuyaAdapter = new TuyaAdapter({
        baseUrl: tuyaConfig.baseUrl || 'https://openapi.tuyaeu.com',
        accessKey: tuyaConfig.accessId,
        secretKey: decryptedSecret,
        debug: process.argv.includes('--dev'),
      });

      const isConnected = await globalTuyaAdapter.testConnection();
      if (isConnected) {
        console.log('[Tuya] ✅ Tuya Cloud API connected');
      } else {
        console.log('[Tuya] ❌ Tuya Cloud API connection failed');
        globalTuyaAdapter = null;
      }
    } catch (error) {
      console.error('[Tuya] Автоподключение ошибка:', error);
      globalTuyaAdapter = null;
      store.delete('tuyaConfig');
    }
  }

  // Инициализация Home Assistant адаптера
  const haConfig = store.get('homeassistantConfig');
  if (haConfig && haConfig.baseUrl && haConfig.token) {
    try {
      // Проверяем тип токена
      if (typeof haConfig.token !== 'string') {
        console.warn('[HomeAssistant] Invalid token type:', typeof haConfig.token);
        store.delete('homeassistantConfig');
        return;
      }

      const decryptedToken = await decrypt(haConfig.token);
      if (!decryptedToken || typeof decryptedToken !== 'string') {
        console.warn('[HomeAssistant] Failed to decrypt token or invalid result type');
        store.delete('homeassistantConfig');
        return;
      }

      globalHomeAssistantAdapter = new HomeAssistantAdapter({
        baseUrl: haConfig.baseUrl,
        token: decryptedToken,
        debug: process.argv.includes('--dev'),
      });

      const isConnected = await globalHomeAssistantAdapter.testConnection();
      if (isConnected) {
        console.log('[HomeAssistant] ✅ Home Assistant API connected');
      } else {
        console.log('[HomeAssistant] ❌ Home Assistant API connection failed');
        globalHomeAssistantAdapter = null; // Сбросить при неудаче
      }
    } catch (error) {
      console.error('[HomeAssistant] Initialization error:', error);
      globalHomeAssistantAdapter = null;
      store.delete('homeassistantConfig');
    }
  }

  // Проверка обновлений через 5 секунд после запуска
  setTimeout(async () => {
    try {
      const updateInfo = await checkForUpdates(APP_VERSION);
      if (updateInfo.hasUpdate && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update-available', updateInfo);
        console.log(`[UpdateChecker] ✅ New version available: ${updateInfo.latestVersion}`);
      } else {
        console.log(`[UpdateChecker] ✅ Running latest version: ${APP_VERSION}`);
      }
    } catch (error) {
      console.log('[UpdateChecker] Check failed:', error.message);
    }
  }, 5000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', async () => {
  isQuitting = true;
  reporter.flush();

  // Stop web server
  if (webServer.isRunning) {
    try {
      await webServer.stop();
      console.log('[WebServer] Stopped on app quit');
    } catch (error) {
      console.error('[WebServer] Error stopping on quit:', error);
    }
  }

  // Close all Bambu Lab connections
  for (const [printerId, adapter] of bambuConnections.entries()) {
    try {
      await adapter.closeConnection();
      console.log(`Closed Bambu Lab connection for printer: ${printerId}`);
    } catch (error) {
      console.error(`Error closing Bambu connection for ${printerId}:`, error);
    }
  }
  bambuConnections.clear();

  if (tabsWindow && !tabsWindow.isDestroyed()) {
    tabsWindow.destroy();
  }
});
