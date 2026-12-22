/** Проверка новых версий в GitHub Releases. */

// Обычная страница, а не api.github.com: у API лимит 60 запросов в час на внешний IP,
// и при его исчерпании (в том числе соседями по сети) он отвечает 403.
const LATEST_RELEASE_URL = 'https://github.com/Rodov/KCP/releases/latest';
const REQUEST_TIMEOUT = 10000;

/** @returns {boolean} true, если версия a новее версии b */
export function isNewerVersion(a, b) {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] || 0) - (right[i] || 0);
    if (difference) return difference > 0;
  }
  return false;
}

/**
 * Страница последнего релиза перенаправляет на .../releases/tag/vX.Y.Z — оттуда и версия.
 * Если проверить не удалось, выбрасывает ошибку: сбой сети — не «обновлений нет».
 */
export async function checkForUpdates(currentVersion) {
  const response = await fetch(LATEST_RELEASE_URL, {
    method: 'HEAD',
    redirect: 'manual',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT),
  });
  const releaseUrl = response.headers.get('location') || '';
  const latestVersion = releaseUrl.match(/\/releases\/tag\/v?(\d+(?:\.\d+)*)$/)?.[1];
  if (!latestVersion) throw new Error(`GitHub: HTTP ${response.status}`);

  return {
    hasUpdate: isNewerVersion(latestVersion, currentVersion),
    latestVersion,
    currentVersion,
    releaseUrl,
  };
}
