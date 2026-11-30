import { Icon } from "./Icon.jsx";
import { Leds } from "./Leds.jsx";
import { devices, deviceList, powerOff, setTarget, target } from "../store.js";

const status = (device) => {
  if (device.online === undefined) return ["connecting", "Connecting…"];
  if (!device.online) return ["offline", "No response"];
  return ["online", "Online"];
};

// Both devices' live state; the selected one is the destination for whatever you pick below.
export const DeviceStrip = () => (
  <div class="strip" role="radiogroup" aria-label="Send to">
    {deviceList.map(({ id, name }) => {
      const device = devices.value[id];
      const selected = target.value === id;
      const [state, text] = status(device);
      return (
        <div key={id} class={`device-wrap${selected ? " selected" : ""}`}>
          <button role="radio" aria-checked={selected}
            class={`device${selected ? " selected" : ""}`} onClick={() => setTarget(id)}
            aria-label={`${name}, ${text}${selected ? ", selected" : ""}`}>
            <span class="device-head">
              <span class={`dot ${state}`} title={text} />
              <strong>{name}</strong>
              {selected && <span class="tag accent">Sending to</span>}
            </span>
            <Leds pixels={device.pixels} size={selected ? "lg" : "md"} dim={!selected} />
          </button>
          <button class="icon-btn power" onClick={() => powerOff(id)}
            aria-label={`Turn off ${name}'s lights`} title={`Turn off ${name}'s lights`}>
            <Icon name="power" size={16} />
          </button>
        </div>
      );
    })}
  </div>
);
