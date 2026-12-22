/** Проверка новых версий в GitHub Releases. */

const LATEST_RELEASE_URL = 'https://api.github.com/repos/Rodov/KCP/releases/latest';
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
 * Если проверить не удалось, выбрасывает ошибку: сбой сети — не «обновлений нет».
 */
export async function checkForUpdates(currentVersion) {
  const response = await fetch(LATEST_RELEASE_URL, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': '3D-Printer-Control-Panel' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT),
  });
  if (!response.ok) throw new Error(`GitHub: HTTP ${response.status}`);

  const release = await response.json();
  const latestVersion = String(release.tag_name || '').replace(/^v/, '');
  if (!/^\d+(\.\d+)*$/.test(latestVersion)) {
    throw new Error(`GitHub: unexpected version "${release.tag_name}"`);
  }
  if (!isNewerVersion(latestVersion, currentVersion)) return { hasUpdate: false, currentVersion };

  return {
    hasUpdate: true,
    latestVersion,
    currentVersion,
    releaseUrl: release.html_url,
    releaseNotes: release.body,
    releaseName: release.name,
    publishedAt: release.published_at,
  };
}
