import type { Config } from "tailwindcss";

// 色、余白、文字の大きさはここにまとめた値だけを使う（docs/11_dev_guide.md の3.4）
// 値は Figma の「C案：付箋」から取った（docs/05_screens.md の3章）
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // 文字、主なボタン
        ink: { DEFAULT: "#1c1b19", soft: "#3a3833" },
        // 付箋の黄色。付箋、まだ読めないレビューの案内に使う
        note: { DEFAULT: "#f9d967", light: "#fbe696", pale: "#fdf6d3" },
        // リンクと、その画面でいちばんしてほしい操作
        brand: { DEFAULT: "#3758bc", dark: "#2a4596", light: "#dee6f8" },
        link: "#2551c3",
        // 目立たせたい数
        accent: "#b84012",
        danger: { DEFAULT: "#b0221c", light: "#fdeae6" },
        pastel: {
          blue: "#dee6f8",
          green: "#e9f1e5",
          peach: "#f8e8dd",
          purple: "#ece6f6",
          sand: "#f2ebd5",
          aqua: "#e0eeef",
        },
        gray: {
          50: "#f7f6f2",
          100: "#eeece6",
          200: "#e3e1d9",
          300: "#cfcac0",
          400: "#888782",
          600: "#44423d",
          700: "#44423d",
          900: "#1c1b19",
        },
      },
      borderRadius: { DEFAULT: "11px", lg: "15px", xl: "17px" },
      fontFamily: {
        sans: [
          "Noto Sans JP Variable",
          "Noto Sans JP",
          "Hiragino Sans",
          "Hiragino Kaku Gothic ProN",
          "Yu Gothic Medium",
          "Yu Gothic",
          "Meiryo",
          "sans-serif",
        ],
        mono: ["Roboto Mono Variable", "Roboto Mono", "Menlo", "monospace"],
      },
      fontSize: {
        xs: ["0.75rem", { lineHeight: "1.1875rem" }],
        // 補足の文
        hint: ["0.8125rem", { lineHeight: "1.3125rem", fontWeight: "400" }],
        sm: ["0.875rem", { lineHeight: "1.4375rem" }],
        // 入力欄、概要
        md: ["0.9375rem", { lineHeight: "1.625rem" }],
        card: ["1.0625rem", { lineHeight: "1.625rem" }],
        xl: ["1.25rem", { lineHeight: "2rem" }],
        "2xl": ["1.875rem", { lineHeight: "2.75rem" }],
        hero: ["2.625rem", { lineHeight: "3.5625rem" }],
      },
      maxWidth: { page: "1190px" },
      lineHeight: { body: "1.75" },
    },
  },
  plugins: [],
} satisfies Config;
