import { describe, expect, it } from "vitest";
import { createMockTransport } from "../src/transport/mock.js";

const devices = [{ id: "a", name: "A" }, { id: "b", name: "B" }];
const setup = async () => {
  const messages = [];
  const transport = createMockTransport(devices, { latency: 0 });
  await transport.connect((id, message) => messages.push([id, message]));
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  return { transport, messages, settle };
};

describe("mock devices", () => {
  it("saves presets with descriptions and answers getPresets", async () => {
    const { transport, messages, settle } = await setup();
    const pixels = Array.from({ length: 8 }, () => [1, 2, 3, 0.1]);
    await transport.publish("a", { command: "savePreset", name: "🌅 Sunrise", description: "Warm", pixels });
    await settle();
    const presets = messages.at(-1)[1].presets;
    expect(presets.at(-1)).toEqual({ name: "🌅 Sunrise", description: "Warm", pixels });
    transport.close();
  });

  it("mirrors button A to the partner device", async () => {
    const { transport, messages, settle } = await setup();
    const pixels = Array.from({ length: 8 }, () => [9, 9, 9, 0.5]);
    await transport.publish("a", { command: "setPixels", pixels });
    await settle();
    await transport.publish("a", { command: "pressButton", button: "A" });
    await settle();
    expect(messages.some(([id, m]) => id === "b" && m.pixels?.[0][0] === 9)).toBe(true);
    transport.close();
  });
});
