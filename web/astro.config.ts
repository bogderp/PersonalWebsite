import tailwindcss from "@tailwindcss/vite";
import { defineConfig, fontProviders } from "astro/config";

export default defineConfig({
  output: "static",
  site: process.env.PUBLIC_SITE_URL ?? "https://bogdan.pozderca.com",
  devToolbar: { enabled: false },
  vite: {
    plugins: [tailwindcss()],
    server: {
      proxy: { "/api": process.env.API_PROXY_TARGET ?? "http://127.0.0.1:8000" },
    },
  },
  fonts: [
    {
      provider: fontProviders.local(),
      name: "Archivo",
      cssVariable: "--font-archivo",
      fallbacks: ["Helvetica Neue", "Arial", "sans-serif"],
      options: {
        variants: [
          {
            weight: "100 900",
            style: "normal",
            stretch: "62% 125%",
            display: "swap",
            src: ["./src/assets/fonts/Archivo-Variable.woff2"],
          },
        ],
      },
    },
  ],
});
