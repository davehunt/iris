import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import { execSync } from "node:child_process";

// The commit this site was built from, compared with what each device reports.
const revision = () => {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try { return execSync("git rev-parse HEAD", { encoding: "utf8" }).trim(); } catch { return ""; }
};

export default defineConfig({
  base: "./",
  define: { __IRIS_REVISION__: JSON.stringify(revision()) },
  appType: "mpa",
  plugins: [
    preact(),
    // config.js is deployed separately (secrets), so it must stay a classic script outside the bundle.
    { name: "runtime-config", transformIndexHtml: () => [
      { tag: "script", attrs: { src: "./config.js" }, injectTo: "head-prepend" }] },
  ],
  server: { fs: { allow: [".."] } },
  test: { include: ["tests/**/*.test.js"], environment: "node" },
});
