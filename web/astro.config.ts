import tailwindcss from "@tailwindcss/vite";
import { defineConfig, fontProviders } from "astro/config";

export default defineConfig({
  output: "static",
  site: process.env.PUBLIC_SITE_URL ?? "https://bogdan.pozderca.com",
  devToolbar: { enabled: false },
  vite: { plugins: [tailwindcss()] },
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
