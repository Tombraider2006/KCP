/**
 * Журналы событий (история статусов, события аналитики): одна строка файла — одна запись.
 * Новые записи дописываются в конец, поэтому запись не замедляется с ростом журнала.
 */
import fs from 'fs';
import path from 'path';
import { app } from 'electron';

const LOG_NAMES = ['statusHistory', 'analyticsEvents'];

function getLogPath(name) {
  if (!LOG_NAMES.includes(name)) throw new Error(`Unknown log: ${name}`);
  return path.join(app.getPath('userData'), `${name}.jsonl`);
}

const toLines = (records) => records.map((record) => `${JSON.stringify(record)}\n`).join('');

export function hasEventLog(name) {
  return fs.existsSync(getLogPath(name));
}

export function readEventLog(name) {
  if (!hasEventLog(name)) return [];
  const records = [];
  for (const line of fs.readFileSync(getLogPath(name), 'utf8').split('\n')) {
    if (!line) continue;
    try {
      records.push(JSON.parse(line));
    } catch {
      // Строка не дописана: компьютер выключился во время записи
    }
  }
  return records;
}

export function appendEventLog(name, records) {
  // Перевод строки в начале отделяет записи от недописанной строки
  if (records.length) fs.appendFileSync(getLogPath(name), `\n${toLines(records)}`);
}

export function rewriteEventLog(name, records) {
  const file = getLogPath(name);
  fs.writeFileSync(`${file}.tmp`, toLines(records));
  fs.renameSync(`${file}.tmp`, file);
}
