const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  openPrinterWindow: (printer) => ipcRenderer.invoke('open-printer-window', printer),
  focusPrinterWindow: (printerId) => ipcRenderer.invoke('focus-printer-window', printerId),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),

  onMenuAddPrinter: (callback) => ipcRenderer.on('menu-add-printer', callback),
  onMenuTestAll: (callback) => ipcRenderer.on('menu-test-all', callback),
  onShowTelegramHelpModal: (callback) => ipcRenderer.on('show-telegram-help-modal', callback),
  onShowBambuHelpModal: (callback) => ipcRenderer.on('show-bambu-help-modal', callback),
  onCheckUpdatesMenu: (callback) => ipcRenderer.on('check-updates-menu', callback),
  onShowAboutModal: (callback) => ipcRenderer.on('show-about-modal', callback),
  onPrinterTabAction: (callback) =>
    ipcRenderer.on('printer-tab-action', (event, ...args) => callback(...args)),
  syncPrinterTabs: (printers) => ipcRenderer.send('sync-printer-tabs', printers),
  sendPrinterPowerState: (printerId, isOn) =>
    ipcRenderer.send('printer-power-state', printerId, isOn),
  onLanguageChanged: (callback) => ipcRenderer.on('language-changed', callback),
  onGetPrinterData: (callback) => ipcRenderer.on('get-printer-data', callback),

  removeAllListeners: (channel) => ipcRenderer.removeAllListeners(channel),

  // Значок у часов
  updateTray: (state) => ipcRenderer.invoke('update-tray', state),

  // Key-value storage API backed by electron-store in main process
  storeGet: (key, defaultValue) => ipcRenderer.invoke('store-get', key, defaultValue),
  storeSet: (key, value) => ipcRenderer.invoke('store-set', key, value),

  // Encryption API for secure credential storage
  encrypt: (text) => ipcRenderer.invoke('encrypt-data', text),
  decrypt: (encryptedText) => ipcRenderer.invoke('decrypt-data', encryptedText),
  encryptData: (text) => ipcRenderer.invoke('encrypt-data', text), // Алиас
  decryptData: (encryptedText) => ipcRenderer.invoke('decrypt-data', encryptedText), // Алиас

  // Bambu Lab data transmission
  sendBambuData: (printerId, data) => ipcRenderer.send('send-bambu-data', printerId, data),

  // Bambu Lab MQTT connection management
  testBambuConnection: (printerData) => ipcRenderer.invoke('test-bambu-connection', printerData),
  closeBambuConnection: (printerId) => ipcRenderer.invoke('close-bambu-connection', printerId),
  getBambuPrinterData: (printerId) => ipcRenderer.invoke('get-bambu-printer-data', printerId),
  requestBambuStatus: (printerId) => ipcRenderer.invoke('request-bambu-status', printerId),
  onBambuPrinterUpdate: (callback) =>
    ipcRenderer.on('bambu-printer-update', (event, ...args) => callback(...args)),
  removeBambuUpdateListener: () => ipcRenderer.removeAllListeners('bambu-printer-update'),

  // Network Scanner
  scanNetwork: () => ipcRenderer.invoke('scan-network'),
  onScanProgress: (callback) =>
    ipcRenderer.on('scan-progress', (event, ...args) => callback(...args)),
  removeScanProgressListener: () => ipcRenderer.removeAllListeners('scan-progress'),

  // Send IPC messages
  send: (channel, ...args) => {
    const validChannels = ['show-telegram-help', 'show-bambu-help'];
    if (validChannels.includes(channel)) {
      ipcRenderer.send(channel, ...args);
    }
  },

  // Web Server Management
  startWebServer: (port) => ipcRenderer.invoke('start-web-server', port),
  stopWebServer: () => ipcRenderer.invoke('stop-web-server'),
  getWebServerInfo: () => ipcRenderer.invoke('get-web-server-info'),
  openWebInterface: () => ipcRenderer.invoke('open-web-interface'),
  openExternalLink: (url) => ipcRenderer.invoke('open-external-link', url),
  updatePrinterData: (printerId, data) =>
    ipcRenderer.invoke('update-printer-data', printerId, data),

  // Shell API
  shell: {
    openExternal: (url) => ipcRenderer.invoke('open-external-link', url),
  },
  getNetworkInterfaces: () => ipcRenderer.invoke('get-network-interfaces'),
  onWebServerStatus: (callback) =>
    ipcRenderer.on('web-server-status', (event, ...args) => callback(...args)),
  removeWebServerStatusListener: () => ipcRenderer.removeAllListeners('web-server-status'),

  diagnostics: {
    trackPrinterAdded: (type) => ipcRenderer.invoke('diagnostics-track-printer-added', type),
    updatePrinters: (list) => ipcRenderer.invoke('diagnostics-update-printers', list),
    trackFeature: (name) => ipcRenderer.invoke('diagnostics-track-feature', name),
    trackAnalyticsView: () => ipcRenderer.invoke('diagnostics-track-analytics-view'),
    trackExport: (format) => ipcRenderer.invoke('diagnostics-track-export', format),
    forceSync: () => ipcRenderer.invoke('diagnostics-force-sync'),
    setTheme: (theme) => ipcRenderer.invoke('diagnostics-set-theme', theme),
    setWebServer: (enabled) => ipcRenderer.invoke('diagnostics-set-webserver', enabled),

    // === НОВЫЕ МЕТОДЫ АНАЛИТИКИ v1.5.36 ===
    trackSmartPlugConfig: (type, configured) =>
      ipcRenderer.invoke('diagnostics-track-smartplug-config', type, configured),
    updateSmartPlugsStats: (printers) =>
      ipcRenderer.invoke('diagnostics-update-smartplugs-stats', printers),
    trackBatchAdd: (count) => ipcRenderer.invoke('diagnostics-track-batch-add', count),
    trackNetworkScan: () => ipcRenderer.invoke('diagnostics-track-network-scan'),
    trackPrintEvent: (eventType) => ipcRenderer.invoke('diagnostics-track-print-event', eventType),
    updateTemperatures: (data) => ipcRenderer.invoke('diagnostics-update-temperatures', data),
    trackManualPlugToggle: () => ipcRenderer.invoke('diagnostics-track-manual-plug-toggle'),
    trackWebServerStart: (port) => ipcRenderer.invoke('diagnostics-track-webserver-start', port),
    trackAnalyticsOpen: () => ipcRenderer.invoke('diagnostics-track-analytics-open'),
    trackHelpPageOpen: () => ipcRenderer.invoke('diagnostics-track-help-page-open'),
  },

  // === LICENSING SYSTEM ===
  licensing: {
    init: () => ipcRenderer.invoke('licensing-init'),
    getStatus: () => ipcRenderer.invoke('licensing-get-status'),
    getLicenseInfo: () => ipcRenderer.invoke('licensing-get-status'), // Алиас для getStatus
    getCurrentLicense: () => ipcRenderer.invoke('licensing-get-status'), // Ещё один алиас
    checkLicense: (printerCount) => ipcRenderer.invoke('licensing-check', printerCount),
    canAddPrinter: () => ipcRenderer.invoke('licensing-can-add-printer'),
    activateLicense: (key) => ipcRenderer.invoke('licensing-activate', key),
    requestLicense: (params) => ipcRenderer.invoke('licensing-request', params),
    getHWID: () => ipcRenderer.invoke('licensing-get-hwid'),
  },

  // Tuya Smart Plug Management
  setupTuya: (config) => ipcRenderer.invoke('setup-tuya', config),
  tuyaGetDevices: () => ipcRenderer.invoke('tuya-get-devices'),
  tuyaLinkDevice: (printerId, deviceId, settings) =>
    ipcRenderer.invoke('tuya-link-device', printerId, deviceId, settings),
  tuyaUnlinkDevice: (printerId) => ipcRenderer.invoke('tuya-unlink-device', printerId),
  tuyaControlDevice: (printerId, action) =>
    ipcRenderer.invoke('tuya-control-device', printerId, action),
  tuyaGetEnergyStats: (printerId) => ipcRenderer.invoke('tuya-get-energy-stats', printerId),
  tuyaGetDeviceStatus: (printerId) => ipcRenderer.invoke('tuya-get-device-status', printerId),

  // Home Assistant Management
  setupHomeAssistant: (config) => ipcRenderer.invoke('setup-homeassistant', config),
  haGetSwitches: () => ipcRenderer.invoke('ha-get-switches'),
  haLinkDevice: (printerId, entityId, settings) =>
    ipcRenderer.invoke('ha-link-device', printerId, entityId, settings),
  haUnlinkDevice: (printerId) => ipcRenderer.invoke('ha-unlink-device', printerId),
  haControlSwitch: (printerId, action) =>
    ipcRenderer.invoke('ha-control-switch', printerId, action),
  haGetSwitchStatus: (printerId) => ipcRenderer.invoke('ha-get-switch-status', printerId),
  haReconnect: () => ipcRenderer.invoke('ha-reconnect'),

  // Слушатели событий для Smart Plugs
  onPrinterPoweredOff: (callback) =>
    ipcRenderer.on('printer-powered-off', (event, ...args) => callback(...args)),
  onPrinterEmergencyShutdown: (callback) =>
    ipcRenderer.on('printer-emergency-shutdown', (event, ...args) => callback(...args)),
  removePowerOffListener: () => ipcRenderer.removeAllListeners('printer-powered-off'),
  removeEmergencyShutdownListener: () =>
    ipcRenderer.removeAllListeners('printer-emergency-shutdown'),

  // Update Checker
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  openReleasePage: (url) => ipcRenderer.invoke('open-release-page', url),
  onUpdateAvailable: (callback) =>
    ipcRenderer.on('update-available', (event, ...args) => callback(...args)),
  removeUpdateListener: () => ipcRenderer.removeAllListeners('update-available'),
});
