/// <reference types="vitest" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// ビルド結果は server/public/ に出す（index.php と .htaccess は消さない）
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "../server/public",
    emptyOutDir: false,
    // 小さい書体のファイルをCSSに埋め込むと、CSP（default-src 'self'）で止まる
    assetsInlineLimit: 0,
  },
  server: {
    port: 5173,
    // /api はローカルの PHP（docker compose の :8080）へ転送する
    proxy: { "/api": "http://localhost:8080" },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    css: false,
  },
});
