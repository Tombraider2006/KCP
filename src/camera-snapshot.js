/**
 * Запасной способ получить картинку с камеры — по HTTP.
 * Адрес может отдавать и один снимок, и бесконечный видеопоток (MJPEG): в обоих случаях
 * берём первый полный кадр JPEG и закрываем соединение.
 */

import http from 'http';

const TIMEOUT = 3000;
const MAX_SIZE = 5 * 1024 * 1024;
const JPEG_START = Buffer.from([0xff, 0xd8, 0xff]);
const JPEG_END = Buffer.from([0xff, 0xd9]);

/** Первый полный кадр в данных; null — кадр ещё не пришёл целиком. */
export function findJpeg(data) {
  const start = data.indexOf(JPEG_START);
  if (start < 0) return null;
  const end = data.indexOf(JPEG_END, start + JPEG_START.length);
  return end < 0 ? null : data.subarray(start, end + JPEG_END.length);
}

/** Кадр с адреса (Buffer); ошибка — если за отведённое время его нет. */
export function fetchJpeg(url, timeout = TIMEOUT) {
  return new Promise((resolve, reject) => {
    const finish = (error, frame) => {
      clearTimeout(timer);
      request.destroy();
      if (error) reject(error);
      else resolve(frame);
    };
    const request = http.get(url, (response) => {
      if (response.statusCode !== 200) return finish(new Error(`HTTP ${response.statusCode}`));
      let data = Buffer.alloc(0);
      response.on('data', (chunk) => {
        data = Buffer.concat([data, chunk]);
        const frame = findJpeg(data);
        if (frame) finish(null, frame);
        else if (data.length > MAX_SIZE) finish(new Error('No JPEG in response'));
      });
      response.on('end', () => finish(new Error('No JPEG in response')));
      response.on('error', finish);
    });
    request.on('error', finish);
    const timer = setTimeout(() => finish(new Error('Timeout')), timeout);
  });
}

/** Перебирает известные адреса камеры; null — ни один не ответил картинкой. */
export async function fetchHttpSnapshot(ip) {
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
      return await fetchJpeg(url);
    } catch (error) {
      console.log(`[CAMERA] HTTP failed for ${url}: ${error.message}`);
    }
  }
  return null;
}
