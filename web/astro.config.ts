import tailwindcss from "@tailwindcss/vite";
import { defineConfig, fontProviders } from "astro/config";
import { resumePdf } from "./src/integrations/resume-pdf";

export default defineConfig({
  output: "static",
  site: process.env.PUBLIC_SITE_URL ?? "https://bogdan.pozderca.com",
  devToolbar: { enabled: false },
  integrations: [resumePdf()],
  vite: {
    plugins: [tailwindcss()],
    worker: { format: "es" },
    // "hidden" writes maps without a sourceMappingURL comment; only the chunk report reads them.
    build: process.env.REPORT_SOURCEMAP === "1" ? { sourcemap: "hidden" } : {},
    server: {
      // /api/chat first: the first matching prefix wins, and it must not reach the api.
      proxy: {
        "/api/chat": { target: process.env.CHAT_PROXY_TARGET ?? "http://127.0.0.1:8001", changeOrigin: true },
        "/api": { target: process.env.API_PROXY_TARGET ?? "http://127.0.0.1:8000", changeOrigin: true, ws: true },
      },
    },
  },
  fonts: [
    {
      provider: fontProviders.local(),
      name: "Archivo",
      cssVariable: "--font-archivo",
      // "Archivo Fallback" is the metric-matched face in global.css.
      fallbacks: ["Archivo Fallback", "Helvetica Neue", "Arial", "sans-serif"],
      optimizedFallbacks: false,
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
