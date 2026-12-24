/**
 * Очередь запросов к принтерам. Без неё сотни запросов уходят одновременно, ждут свободного
 * соединения в самом браузере и не успевают ответить: рабочие принтеры выглядят отключёнными.
 */
/* exported queuePrinterTask */

const POLL_LIMIT = 80; // одновременных запросов к принтерам на связи и столько же к остальным
const pollQueues = {
  online: { running: 0, waiting: [] },
  offline: { running: 0, waiting: [] }, // не ответившие занимают место, пока не выйдет время
};
const queuedPrinterTasks = new Map(); // «вид:принтер» → обещание, пока задание не выполнено

function runPollQueue(queue) {
  while (queue.running < POLL_LIMIT && queue.waiting.length) {
    queue.running++;
    queue.waiting.shift()().finally(() => {
      queue.running--;
      runPollQueue(queue);
    });
  }
}

/**
 * Ставит задание в очередь. Пока оно не выполнено, такое же для этого принтера не добавляется.
 * @param {Object} printer
 * @param {string} kind - вид задания
 * @param {Function} task - асинхронная функция
 */
function queuePrinterTask(printer, kind, task) {
  const key = `${kind}:${printer.id}`;
  const queued = queuedPrinterTasks.get(key);
  if (queued) return queued;

  const queue = pollQueues[printer.status === 'offline' ? 'offline' : 'online'];
  const promise = new Promise((resolve) => {
    queue.waiting.push(async () => {
      try {
        // Принтер могли удалить, пока задание ждало
        if (printers.includes(printer)) await task(printer);
      } catch (error) {
        console.error(`[Queue] ${printer.name}: ${kind}`, error);
      } finally {
        queuedPrinterTasks.delete(key);
        resolve();
      }
    });
  });
  queuedPrinterTasks.set(key, promise);
  runPollQueue(queue);
  return promise;
}
