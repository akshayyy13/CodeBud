import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // The responsive table package references Node's global for DOM types.
  define: { global: "globalThis" },
  envPrefix: "REACT_APP_",
  server: { port: 3000, strictPort: true },
  build: { outDir: "build" },
});
