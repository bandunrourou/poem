// 存档适配：localStorage + 内存降级（REQ-F-07-03）
const KEY_PREFIX = 'shiyun.save.v1.';

export function createStorage() {
  let mem = {};
  let available = true;
  try {
    const t = '__shiyun_probe__';
    localStorage.setItem(t, '1');
    localStorage.removeItem(t);
  } catch (e) {
    available = false;
  }
  return {
    isAvailable() { return available; },
    get(poetId) {
      try {
        if (available) {
          const raw = localStorage.getItem(KEY_PREFIX + poetId);
          if (raw) return JSON.parse(raw);
        }
      } catch (e) { /* ignore */ }
      return (poetId in mem) ? mem[poetId] : null;
    },
    set(poetId, obj) {
      mem[poetId] = obj;
      try {
        if (available) localStorage.setItem(KEY_PREFIX + poetId, JSON.stringify(obj));
      } catch (e) { available = false; }
    },
    remove(poetId) {
      try {
        if (available) localStorage.removeItem(KEY_PREFIX + poetId);
      } catch (e) { /* ignore */ }
      delete mem[poetId];
    }
  };
}