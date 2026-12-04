import { useEffect, useState } from "preact/hooks";
import { Icon } from "../components/Icon.jsx";
import { Leds } from "../components/Leds.jsx";
import { Calibration } from "../components/Calibration.jsx";
import { askConfirm } from "../components/Dialogs.jsx";
import {
  clearWireLog, connection, deviceList, devices, isCurrent, mock, ping, powerOff, pressButton, refresh, requestInfo,
  requestLogs, shortRevision, siteRevision, toast, updateDevice, wireLog,
} from "../store.js";

const time = (at) => new Date(at).toLocaleTimeString([], { hour12: false });
const ago = (at) => {
  if (!at) return "never";
  const s = Math.round((Date.now() - at) / 1000);
  return s < 60 ? `${s}s ago` : `${Math.round(s / 60)}m ago`;
};
const duration = (total) => {
  let s = Math.max(0, Math.floor(total));
  if (s < 60) return `${s}s`;
  const parts = [];
  for (const [unit, size] of [["w", 604800], ["d", 86400], ["h", 3600], ["m", 60]]) {
    const n = Math.floor(s / size);
    s -= n * size;
    if (n) parts.push(`${n}${unit}`);
  }
  return parts.slice(0, 2).join(" ");
};
const summary = (message) => {
  const text = JSON.stringify(message, (key, value) => (
    (key === "pixels" || key === "logs") && Array.isArray(value) ? `[${value.length}]` : value));
  return text.length > 140 ? `${text.slice(0, 140)}…` : text;
};

const report = () => ({
  generatedAt: new Date().toISOString(),
  mode: mock ? "mock" : "pubnub",
  connection: connection.value,
  userAgent: navigator.userAgent,
  siteRevision,
  devices: Object.fromEntries(deviceList.map(({ id, name }) => {
    const { online, lastSeen, rtt, info, deviceLogs } = devices.value[id];
    return [id, { name, online, lastSeen, rtt, info, deviceLogs }];
  })),
  wireLog: wireLog.value,
});

export const Diagnostics = () => {
  const [filter, setFilter] = useState("all");
  const [paused, setPaused] = useState(null);
  useEffect(() => { deviceList.forEach(({ id }) => requestInfo(id)); }, []);
  const update = async (id, name) => {
    if (await askConfirm(`Update ${name}'s device?`, "It will download the latest release and restart, which takes a few minutes.", "Update"))
      updateDevice(id);
  };
  const source = paused ?? wireLog.value;
  const entries = source.filter((e) => filter === "all" || e.device === filter).slice().reverse();
  const copy = async () => {
    await navigator.clipboard.writeText(JSON.stringify(report(), null, 2));
    toast("Copied diagnostics", "success");
  };
  const copyText = async (text, what) => {
    await navigator.clipboard.writeText(text);
    toast(`Copied ${what}`, "success");
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(report(), null, 2)], { type: "application/json" }));
    Object.assign(document.createElement("a"), { href: url, download: "iris-diagnostics.json" }).click();
    URL.revokeObjectURL(url);
  };
  return (
    <main class="diagnostics">
      <div class="page-head">
        <a class="icon-btn" href="#/" aria-label="Back"><Icon name="arrowLeft" /></a>
        <h1>Diagnostics</h1>
      </div>
      <p class="muted">
        Connection: <strong>{connection.value}</strong> · Mode: <strong>{mock ? "demo (simulated devices)" : "PubNub"}</strong>
        · Website version: <code>{shortRevision(siteRevision)}</code>
      </p>

      <div class="cards">
        {deviceList.map(({ id, name }) => {
          const d = devices.value[id];
          return (
            <section key={id} class="card">
              <h2>{name} <small class="muted">{id}</small></h2>
              <div class="led-state"><Leds pixels={d.pixels} size="md" /></div>
              <dl>
                <dt>Status</dt><dd>{d.online === undefined ? "unknown" : d.online ? "online" : "no response"}</dd>
                <dt>Last heard</dt><dd>{ago(d.lastSeen)}</dd>
                <dt>Round trip</dt><dd>{d.rtt ? `${d.rtt} ms` : "–"}</dd>
                <dt>Uptime</dt><dd>{d.info?.uptime != null ? duration(d.info.uptime) : "–"}</dd>
                <dt>Version</dt>
                <dd>
                  <code>{shortRevision(d.info?.revision)}</code>{" "}
                  {d.updating
                    ? <span class="tag">Updating…</span>
                    : isCurrent(id) === false && (
                      <button class="tag accent tag-btn" onClick={() => update(id, name)}>Update available</button>
                    )}
                </dd>
              </dl>
              <div class="actions">
                <button class="btn small" onClick={() => ping(id)}>Ping</button>
                <button class="btn small" onClick={() => refresh(id)}>Reload presets</button>
                <button class="btn small" onClick={() => requestLogs(id)}>Device log</button>
              </div>
              <div class="actions buttons" role="group" aria-label={`${name} buttons`}>
                {["A", "B", "C", "D", "E"].map((b) => (
                  <button key={b} class="btn small" title={`Press button ${b}`}
                    aria-label={`Press ${b} on ${name}`} onClick={() => (b === "E" ? powerOff(id) : pressButton(id, b))}>{b}</button>
                ))}
              </div>
              <Calibration id={id} name={name} info={d.info} />
              {d.deviceLogs && (
                <>
                  <button class="btn small" onClick={() => copyText(d.deviceLogs.join("\n"), "device log")}>
                    <Icon name="copy" size={14} /> Copy log
                  </button>
                  <pre class="log" aria-label={`${name} device log`}>{d.deviceLogs.join("\n") || "(empty)"}</pre>
                </>
              )}
            </section>
          );
        })}
      </div>

      <section class="card">
        <div class="section-head">
          <h2>Messages</h2>
          <span class="actions">
            <select aria-label="Filter" value={filter} onChange={(e) => setFilter(e.currentTarget.value)}>
              <option value="all">All</option>
              {deviceList.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <button class="btn small" aria-pressed={paused !== null}
              onClick={() => setPaused(paused ? null : wireLog.value.slice())}>
              {paused ? "Resume" : "Pause"}
            </button>
            <button class="btn small" onClick={copy}><Icon name="copy" size={14} /> Copy</button>
            <button class="btn small" onClick={download}><Icon name="download" size={14} /> Download</button>
            <button class="btn small" onClick={clearWireLog}>Clear</button>
          </span>
        </div>
        <ol class="wire" tabIndex={0} aria-label="Message log">
          {entries.length === 0 && <li class="muted">Nothing yet.</li>}
          {entries.map((e) => (
            <li key={`${e.at}-${e.direction}-${e.device}-${summary(e.message).length}`} class={e.direction}>
              <time>{time(e.at)}</time>
              <b>{e.direction === "out" ? "→" : e.direction === "in" ? "←" : "!"}</b>
              <span class="who">{e.device}</span>
              <details>
                <summary><code>{summary(e.message)}</code></summary>
                <button class="btn small" onClick={() => copyText(JSON.stringify(e.message, null, 2), "message")}>
                  <Icon name="copy" size={14} /> Copy
                </button>
                <pre class="log">{JSON.stringify(e.message, null, 2)}</pre>
              </details>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
};
