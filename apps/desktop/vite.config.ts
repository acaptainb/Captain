import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import pkg from "./package.json" with { type: "json" };

// Fixed port so the future Tauri shell (src-tauri) can point devUrl at it.
export default defineConfig({
  plugins: [react()],
  define: { __Captain_VERSION__: JSON.stringify(pkg.version) },
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  test: { environment: "node" },
});
