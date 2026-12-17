import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// ウィジェットの読み込み先とキー。既定は make seed-dev-widget で作るサンプル作品
const FBP_ORIGIN = process.env.FBP_ORIGIN ?? "http://localhost:8080";
const FBP_WIDGET_KEY = process.env.FBP_WIDGET_KEY ?? "devsample0000000000000000000000k";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "fbp-widget-tag",
      transformIndexHtml: (html) => html.replaceAll("%FBP_ORIGIN%", FBP_ORIGIN).replaceAll("%FBP_WIDGET_KEY%", FBP_WIDGET_KEY),
    },
  ],
});
