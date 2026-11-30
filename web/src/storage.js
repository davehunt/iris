const memory = new Map();
const pick = (kind) => {
  try { return globalThis[kind] ?? undefined; } catch { return undefined; }
};
const make = (kind) => ({
  get(key, fallback) {
    try {
      const raw = pick(kind)?.getItem(key) ?? memory.get(kind + key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch { return fallback; }
  },
  set(key, value) {
    const raw = JSON.stringify(value);
    try { pick(kind)?.setItem(key, raw); } catch { /* private mode */ }
    memory.set(kind + key, raw);
  },
  remove(key) {
    try { pick(kind)?.removeItem(key); } catch { /* private mode */ }
    memory.delete(kind + key);
  },
});
export const local = make("localStorage");
export const session = make("sessionStorage");
