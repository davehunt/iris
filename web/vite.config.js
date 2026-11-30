import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

export default defineConfig({
  base: "./",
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
