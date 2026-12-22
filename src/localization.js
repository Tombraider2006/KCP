/**
 * Языки интерфейса: каждый — один текстовый файл languages/<код>.txt («ключ = текст»).
 * Файлы читаются при запуске из папки программы и из папки пользователя
 * (данные программы → languages); файл пользователя с тем же кодом главнее.
 */

import fs from 'fs';
import path from 'path';

const FALLBACK_LANGUAGE = 'en';
const CODE_PATTERN = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
// Тексты попадают в HTML окон, поэтому из разметки разрешены только простые теги без атрибутов
const ALLOWED_TAG = /^<\/?(?:strong|b|em|i|u|code|br)\s*\/?>$/i;

const languages = new Map(); // код → { code, name, strings }
let currentLanguage = FALLBACK_LANGUAGE;
let currentStrings = {};

function decode(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder('utf-16le').decode(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1251').decode(buffer); // «ANSI» в старом Блокноте
  }
}

function cleanText(text) {
  return text
    .replace(/\\n/g, '\n')
    .replace(/<[^<>]*>/g, (tag) => (ALLOWED_TAG.test(tag) ? tag : ''))
    .replace(/<(?!\/?(?:strong|b|em|i|u|code|br)\s*\/?>)/gi, '‹');
}

/** Разбирает файл языка; null — в файле нет правильного language.code. */
export function parseLanguageFile(buffer) {
  const strings = {};
  for (const line of decode(buffer).split(/\r?\n/)) {
    const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*?)\s*$/);
    if (match && match[2]) strings[match[1]] = cleanText(match[2]);
  }
  const { 'language.code': code, 'language.name': name, ...texts } = strings;
  if (!CODE_PATTERN.test(code || '')) return null;
  return { code, name: name || code, strings: texts };
}

function readFolder(folder) {
  let files = [];
  try {
    // Файлы с «_» в начале — образцы для перевода
    files = fs.readdirSync(folder).filter((name) => /^[^_].*\.txt$/i.test(name));
  } catch {
    return; // папки может не быть
  }
  for (const file of files.sort()) {
    try {
      const language = parseLanguageFile(fs.readFileSync(path.join(folder, file)));
      if (language) languages.set(language.code, language);
      else console.error(`[Localization] ${file}: no valid language.code`);
    } catch (error) {
      console.error(`[Localization] ${file}:`, error.message);
    }
  }
}

/** Читает файлы языков; более поздняя папка главнее. */
export function loadLanguages(folders) {
  languages.clear();
  folders.forEach(readFolder);
}

export function getLanguages() {
  return [...languages.values()].map(({ code, name }) => ({ code, name }));
}

/** Выбирает первый доступный язык из списка («de-DE» подойдёт и к «de»). */
export function selectLanguage(...codes) {
  const available = codes
    .filter(Boolean)
    .flatMap((code) => [code, code.split('-')[0].toLowerCase()])
    .find((code) => languages.has(code));
  currentLanguage = available || FALLBACK_LANGUAGE;
  currentStrings = {
    ...languages.get(FALLBACK_LANGUAGE)?.strings,
    ...languages.get(currentLanguage)?.strings,
  };
  return currentLanguage;
}

export function getLocalization() {
  return { language: currentLanguage, strings: currentStrings };
}

/** Текст на выбранном языке; {имя} заменяется значением из values. */
export function t(key, values = {}) {
  return (currentStrings[key] ?? key).replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match);
}
