/* Тексты интерфейса. Сами строки лежат в файлах languages/*.txt, их читает localization.js. */

let BROWSER_LANGUAGE = 'en';
let TRANSLATIONS = {};

/** Берёт у главного процесса строки выбранного языка. */
function loadLocalization() {
  const { language, strings } = window.electronAPI.getLocalization();
  BROWSER_LANGUAGE = language;
  TRANSLATIONS = strings;
  document.documentElement.lang = language;
}

/** Текст на выбранном языке; {имя} заменяется значением из values. Нет строки — вернёт ключ. */
function t(key, values = {}) {
  return (TRANSLATIONS[key] ?? key).replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match);
}

loadLocalization();
