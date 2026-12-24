/**
 * Настройки программы. Обычный electron-store читает и разбирает файл при каждом обращении,
 * а обращений — несколько на каждый ответ каждого принтера. Здесь прочитанное хранится в памяти.
 */
import Store from 'electron-store';

export default class CachedStore extends Store {
  get store() {
    this.cache ??= super.store;
    return this.cache;
  }

  set store(value) {
    super.store = value;
    this.cache = value;
  }

  /** Файл изменён в обход этого объекта. */
  reload() {
    this.cache = null;
  }
}
