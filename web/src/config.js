const MOCK_CONFIG = {
  pubnub: { publishKey: "", subscribeKey: "", userId: "web" },
  devices: [{ id: "alex-pi", name: "Alex" }, { id: "sam-pi", name: "Sam" }],
};

const params = () => new URLSearchParams(globalThis.location?.search ?? "");
const real = () => {
  const cfg = globalThis.config;
  return cfg && cfg.pubnub?.subscribeKey && cfg.devices?.every((d) => d.id) ? cfg : undefined;
};

// Mock mode is explicit (?mock) or automatic when no config.js with real keys is deployed.
export const isMock = () => params().has("mock") || !real();
export const getConfig = () => (isMock() ? MOCK_CONFIG : real());
