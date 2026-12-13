/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { vercelApi } from "./dev/vite-api.ts";

// No server environment to load: the functions need no key and read no variables.
export default defineConfig({
  plugins: [react(), tailwindcss(), vercelApi()],
  server: { port: 3050 },
  preview: { port: 4183 },
  build: { target: "es2022", sourcemap: true },
  test: {
    include: ["src/**/*.test.ts", "server/**/*.test.ts", "api/**/*.test.ts"],
    environment: "node",
  },
});
