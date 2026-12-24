/**
 * Авторизация Moonraker (Klipper).
 *
 * Все запросы к принтеру идут через klipperFetch(): она подставляет токен,
 * а при ответе 401/403 сама входит по логину и паролю и повторяет запрос.
 * Токен Moonraker живёт около часа, поэтому повторный вход нужен и во время работы.
 */
/* exported klipperFetch, klipperWebSocketUrl, resetKlipperAuth, allowKlipperLoginRetry */

const KLIPPER_LOGIN_TIMEOUT = 15000;

// Идущие сейчас входы: параллельные запросы ждут один общий вход
const klipperLoginsInProgress = new WeakMap();

function isKlipperAuthError(response) {
  return response.status === 401 || response.status === 403;
}

function klipperBaseUrl(printer) {
  return `http://${printer.ip}:${printer.port || 7125}`;
}

/** Забыть токен и отметку об отказе (сменились адрес, логин или пароль). */
function resetKlipperAuth(printer) {
  delete printer.authToken;
  delete printer.authRejected;
}

/** Разрешить новую попытку входа после отказа (ручная проверка). */
function allowKlipperLoginRetry(printer) {
  delete printer.authRejected;
}

async function requestKlipperLogin(printer) {
  const response = await fetch(`${klipperBaseUrl(printer)}/access/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // source не указываем: Moonraker возьмёт свой источник по умолчанию
    body: JSON.stringify({ username: printer.authUsername, password: printer.authPassword }),
    signal: AbortSignal.timeout(KLIPPER_LOGIN_TIMEOUT),
  });

  if (!response.ok) {
    // Не повторяем вход с отклонёнными данными при каждом опросе:
    // Moonraker может заблокировать адрес (max_login_attempts)
    if (response.status >= 400 && response.status < 500) {
      printer.authRejected = true;
    }
    return false;
  }

  const data = await response.json();
  if (!data.result?.token) return false;
  printer.authToken = data.result.token;
  return true;
}

function loginToKlipper(printer) {
  if (!printer.authUsername || !printer.authPassword || printer.authRejected) {
    return Promise.resolve(false);
  }
  let login = klipperLoginsInProgress.get(printer);
  if (!login) {
    login = requestKlipperLogin(printer).finally(() => klipperLoginsInProgress.delete(printer));
    klipperLoginsInProgress.set(printer, login);
  }
  return login;
}

/**
 * Запрос к Moonraker с авторизацией.
 * @param {Object} printer - принтер (ip, port, authUsername, authPassword, authToken)
 * @param {string} path - путь, например /printer/info
 * @param {Object} options - параметры fetch и timeout в мс (без timeout ждём без ограничения)
 */
async function klipperFetch(printer, path, { timeout, ...init } = {}) {
  const send = (token) => {
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(`${klipperBaseUrl(printer)}${path}`, {
      ...init,
      headers,
      signal: timeout ? AbortSignal.timeout(timeout) : undefined,
    });
  };

  const usedToken = printer.authToken;
  const response = await send(usedToken);
  if (!isKlipperAuthError(response)) return response;

  // Токен уже обновил параллельный запрос
  if (printer.authToken && printer.authToken !== usedToken) return send(printer.authToken);

  delete printer.authToken;
  if (await loginToKlipper(printer)) return send(printer.authToken);

  // Просроченный токен мешает и там, где пароль не нужен (trusted_clients)
  return usedToken ? send(null) : response;
}

/**
 * Адрес WebSocket. Браузер не умеет передавать в WebSocket заголовок Authorization,
 * поэтому для принтера с паролем берём у Moonraker одноразовый токен (живёт 5 секунд).
 */
async function klipperWebSocketUrl(printer, timeout) {
  const url = `ws://${printer.ip}:${printer.port || 7125}/websocket`;
  if (!printer.authToken) return url;

  const response = await klipperFetch(printer, '/access/oneshot_token', { timeout });
  if (!response.ok) throw new Error(`oneshot_token: HTTP ${response.status}`);
  const data = await response.json();
  return `${url}?token=${encodeURIComponent(data.result)}`;
}
