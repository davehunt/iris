import { SPECIAL_PRESETS, effectById } from "../effects.js";
import { offFrame } from "../pixels.js";

const STALE_REVISION = "a1b2c3d4e5f6a7b8c9d0a1b2c3d4e5f6a7b8c9d0";

const dim = (rgb, b = 0.1) => Array.from({ length: 8 }, () => [...rgb, b]);
const DEFAULTS = [
  { name: "🩷", pixels: dim([247, 0, 162]), default: true },
  { name: "🎉", pixels: dim([255, 0, 0]), default: true },
  { name: "🙂", pixels: dim([0, 150, 14]), default: true },
  { name: "🌈", pixels: [[255, 0, 0], [255, 38, 0], [255, 146, 0], [254, 251, 0], [0, 249, 0], [4, 50, 255], [147, 32, 146], [255, 64, 255]].map((c) => [...c, 0.1]), default: true },
];

const MOCK_CALIBRATION = { red: 1, green: 0.55, blue: 0.5 };

// Two in-memory devices that answer the same commands as src/iris.py.
export const createMockTransport = (devices, { latency = 40, effectScale = 1, revision = "" } = {}) => {
  let listener = () => {};
  const state = Object.fromEntries(devices.map((d, i) => [d.id, {
    pixels: offFrame(), custom: [], effect: undefined, started: Date.now(), logs: [],
    // The second device starts behind so the update flow can be tried in demo mode.
    revision: i === 0 || !revision ? revision : STALE_REVISION,
  }]));
  const partnerOf = (id) => devices.find((d) => d.id !== id)?.id;
  const reply = (id, message) => setTimeout(() => listener(id, message), latency);
  const log = (id, text) => {
    const entries = state[id].logs;
    entries.push(`${new Date().toISOString()}:INFO:${text}`);
    if (entries.length > 200) entries.shift();
  };
  const info = (device) => ({
    uptime: Math.round((Date.now() - device.started) / 1000), revision: device.revision, mock: true,
    calibration: device.calibration || MOCK_CALIBRATION, calibration_default: MOCK_CALIBRATION,
  });
  const setPixels = (id, pixels) => {
    state[id].pixels = pixels;
    reply(id, { pixels });
  };
  const stopEffect = (id) => {
    clearInterval(state[id].effect);
    state[id].effect = undefined;
  };
  const runEffect = (id, effect) => {
    stopEffect(id);
    const frame = effect.create(Date.now() / 1000);
    const start = performance.now();
    state[id].effect = setInterval(() => {
      const t = ((performance.now() - start) / 1000) * effectScale;
      if (t >= effect.duration) {
        stopEffect(id);
        setPixels(id, effect.staysLit ? frame(effect.duration) : offFrame());
      } else setPixels(id, frame(t));
    }, 250);
  };
  const handle = (id, message) => {
    const device = state[id];
    log(id, `message: ${JSON.stringify(message).slice(0, 120)}`);
    switch (message.command) {
      case "getPixels": return reply(id, { pixels: device.pixels });
      case "getPresets": return reply(id, { presets: [...DEFAULTS, ...device.custom] });
      case "setPixels": stopEffect(id); return setPixels(id, message.pixels);
      case "clearPixels": stopEffect(id); return setPixels(id, offFrame());
      case "savePreset": {
        const preset = { name: message.name, pixels: message.pixels };
        if (message.description) preset.description = message.description;
        device.custom.push(preset);
        return reply(id, { presets: [...DEFAULTS, ...device.custom] });
      }
      case "renamePreset":
        device.custom.forEach((p) => {
          if (p.name !== message.fromName) return;
          p.name = message.toName;
          if (message.description !== undefined) {
            if (message.description) p.description = message.description; else delete p.description;
          }
        });
        return reply(id, { presets: [...DEFAULTS, ...device.custom] });
      case "deletePreset":
        device.custom = device.custom.filter((p) => p.name !== message.name);
        return reply(id, { presets: [...DEFAULTS, ...device.custom] });
      case "getLogs":
        return reply(id, {
          logs: device.logs.slice(-100),
          info: info(device),
        });
      case "setCalibration":
        device.calibration = message.reset ? undefined
          : { red: message.red, green: message.green, blue: message.blue };
        return reply(id, { info: info(device) });
      case "getInfo":
        return reply(id, { info: info(device) });
      case "update":
        reply(id, { update: "started" });
        setTimeout(() => { device.revision = revision; reply(id, { info: info(device) }); }, 1500);
        return undefined;
      case "pressButton": {
        const effect = effectById(message.button);
        if (effect) return runEffect(id, effect);
        stopEffect(id);
        if (message.button === "A") handle(partnerOf(id), { command: "setPixels", pixels: device.pixels });
        else if (message.button === "B" || message.button === "C") {
          const all = [...DEFAULTS, ...device.custom];
          const pick = message.button === "C" ? all[0] : all[Math.floor(Math.random() * all.length)];
          setPixels(id, pick.pixels);
        } else if (message.button === "D") {
          setPixels(id, Array.from({ length: 8 }, () =>
            [0, 0, 0].map(() => Math.floor(Math.random() * 256)).concat(0.1)));
        } else if (message.button === "E") setPixels(id, offFrame());
        return undefined;
      }
      default: return undefined;
    }
  };
  // Tests/e2e can drive devices directly.
  globalThis.__irisMock = { state, handle, effects: SPECIAL_PRESETS.map((e) => e.id) };
  return {
    kind: "mock",
    connect: (onMessage) => { listener = onMessage; return Promise.resolve(); },
    publish: (id, message) => {
      if (state[id]) setTimeout(() => handle(id, message), latency);
      return Promise.resolve();
    },
    close: () => Object.keys(state).forEach(stopEffect),
  };
};
