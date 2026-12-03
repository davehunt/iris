import { signal, computed, batch } from "@preact/signals";
import { getConfig, isMock } from "./config.js";
import { local, session } from "./storage.js";
import { createMockTransport } from "./transport/mock.js";
import { createPubNubTransport } from "./transport/pubnub.js";
import { effectById } from "./effects.js";
import { offFrame } from "./pixels.js";

const LOG_LIMIT = 300;
const PING_INTERVAL = 60_000;
const REPLY_WINDOW = 12_000;

export const config = getConfig();
export const mock = isMock();
export const deviceList = config.devices;
export const nameOf = (id) => deviceList.find((d) => d.id === id)?.name ?? id;
export const partnerOf = (id) => deviceList.find((d) => d.id !== id)?.id;

const emptyDevice = () => ({
  pixels: offFrame(), presets: undefined, lastSeen: undefined, online: undefined,
  rtt: undefined, info: undefined, deviceLogs: undefined, updating: false,
});

export const devices = signal(Object.fromEntries(deviceList.map((d) => [d.id, emptyDevice()])));
export const connection = signal("connecting");
export const wireLog = signal([]);

const validMe = (id) => (deviceList.some((d) => d.id === id) ? id : undefined);
export const target = signal(validMe(local.get("iris.target")) ?? deviceList[1]?.id);
// The device you're not sending to: where previews and "show on my device" go.
export const me = computed(() => partnerOf(target.value));
export const favourites = signal(local.get("iris.favourites", []));
export const recent = signal(local.get("iris.recent", []));
export const secret = signal(session.get("iris.secret", false));
export const theme = signal(local.get("iris.theme", undefined));
export const toasts = signal([]);

export const setTarget = (id) => { target.value = id; local.set("iris.target", id); };

export const setTheme = (value) => {
  theme.value = value;
  if (value) local.set("iris.theme", value); else local.remove("iris.theme");
  if (typeof document !== "undefined") {
    if (value) document.documentElement.dataset.theme = value;
    else delete document.documentElement.dataset.theme;
  }
};

export const toast = (message, kind = "info") => {
  const id = Math.random().toString(36).slice(2);
  toasts.value = [...toasts.value, { id, message, kind }];
  setTimeout(() => { toasts.value = toasts.value.filter((t) => t.id !== id); }, 3500);
};

const patchDevice = (id, patch) => {
  devices.value = { ...devices.value, [id]: { ...devices.value[id], ...patch } };
};

const log = (direction, device, message) => {
  const entry = { at: Date.now(), direction, device, message };
  wireLog.value = [...wireLog.value, entry].slice(-LOG_LIMIT);
};

let transport;
const pending = new Map();

const onMessage = (publisher, message) => {
  if (!devices.value[publisher]) return;
  log("in", publisher, message);
  const patch = { lastSeen: Date.now(), online: true };
  const sentAt = pending.get(publisher);
  if (sentAt) { patch.rtt = Date.now() - sentAt; pending.delete(publisher); }
  if (message.pixels) patch.pixels = message.pixels;
  if (message.presets) patch.presets = message.presets;
  if (message.logs) patch.deviceLogs = message.logs;
  if (message.info) patch.info = message.info;
  if (message.info?.revision && message.info.revision === siteRevision) patch.updating = false;
  if (message.update === "unavailable") {
    patch.updating = false;
    toast(`${nameOf(publisher)} can't update itself yet`, "error");
  }
  patchDevice(publisher, patch);
};

export const send = (deviceId, message) => {
  const payload = { ...message, from: config.pubnub.userId };
  log("out", deviceId, payload);
  return Promise.resolve(transport?.publish(deviceId, payload)).catch((error) => {
    log("error", deviceId, { error: String(error) });
    toast(`Couldn't reach ${nameOf(deviceId)}`, "error");
  });
};

export const ping = (deviceId) => {
  pending.set(deviceId, Date.now());
  send(deviceId, { command: "getPixels" });
  setTimeout(() => {
    if (pending.has(deviceId)) { pending.delete(deviceId); patchDevice(deviceId, { online: false }); }
  }, REPLY_WINDOW);
};

export const refresh = (deviceId) => {
  ping(deviceId);
  send(deviceId, { command: "getPresets" });
};

export const requestLogs = (deviceId) => send(deviceId, { command: "getLogs" });
// Gains of 0 to 1 per LED channel, or null to go back to the device's config.ini defaults.
export const setCalibration = (deviceId, gains) => {
  send(deviceId, gains ? { command: "setCalibration", ...gains } : { command: "setCalibration", reset: true });
};
export const requestInfo = (deviceId) => send(deviceId, { command: "getInfo" });

export const siteRevision = typeof __IRIS_REVISION__ === "string" ? __IRIS_REVISION__ : "";
export const shortRevision = (revision) => (revision ? revision.slice(0, 7) : "–");
// undefined until the device has reported a revision (or the site doesn't know its own).
export const isCurrent = (deviceId) => {
  const revision = devices.value[deviceId].info?.revision;
  return revision && siteRevision ? revision === siteRevision : undefined;
};

// The device restarts to update, so poll for its new revision for a few minutes.
export const updateDevice = (deviceId) => {
  patchDevice(deviceId, { updating: true });
  send(deviceId, { command: "update" });
  let tries = 0;
  const timer = setInterval(() => {
    if (isCurrent(deviceId) || ++tries > 30) {
      clearInterval(timer);
      patchDevice(deviceId, { updating: false });
      return;
    }
    requestInfo(deviceId);
  }, 10000);
};

let started = false;
export const start = async () => {
  if (started) return;
  started = true;
  transport = mock ? createMockTransport(deviceList, { revision: siteRevision }) : createPubNubTransport(config);
  try {
    await transport.connect(onMessage, (category) => {
      connection.value = category === "PNConnectedCategory" ? "connected"
        : category === "PNNetworkDownCategory" ? "offline" : connection.value;
      log("status", "-", { category });
    });
    connection.value = "connected";
  } catch (error) {
    connection.value = "offline";
    log("error", "-", { error: String(error) });
  }
  deviceList.forEach((d) => refresh(d.id));
  setInterval(() => deviceList.forEach((d) => ping(d.id)), PING_INTERVAL);
};

// ---- actions -------------------------------------------------------------------------------

const remember = (item) => {
  const entry = { key: item.key, emoji: item.emoji, label: item.label };
  const next = [entry, ...recent.value.filter((r) => r.key !== entry.key)].slice(0, 6);
  recent.value = next;
  local.set("iris.recent", next);
};

export const toggleFavourite = (key) => {
  const next = favourites.value.includes(key)
    ? favourites.value.filter((k) => k !== key) : [...favourites.value, key];
  favourites.value = next;
  local.set("iris.favourites", next);
};

// An item is a saved preset ({pixels}) or a built-in effect ({effect}).
export const apply = (deviceId, item) => {
  if (item.effect) send(deviceId, { command: "pressButton", button: item.effect });
  else send(deviceId, { command: "setPixels", pixels: item.pixels });
  remember(item);
  toast(`${item.emoji} sent to ${nameOf(deviceId)}`, "success");
};

export const pressButton = (deviceId, button) => send(deviceId, { command: "pressButton", button });
export const powerOff = (deviceId) => send(deviceId, { command: "setPixels", pixels: offFrame() });

export const savePreset = (deviceId, { name, description, pixels }) => {
  const message = { command: "savePreset", name, pixels };
  if (description) message.description = description;
  return send(deviceId, message);
};
export const renamePreset = (deviceId, fromName, toName, description) =>
  send(deviceId, { command: "renamePreset", fromName, toName, ...(description !== undefined && { description }) });
export const deletePreset = (deviceId, name) => send(deviceId, { command: "deletePreset", name });

export const unlockSecret = (value = true) => {
  secret.value = value;
  session.set("iris.secret", value);
};

export const clearWireLog = () => batch(() => { wireLog.value = []; });
export { effectById };
