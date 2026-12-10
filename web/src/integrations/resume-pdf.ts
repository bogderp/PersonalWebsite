import { copyFileSync, existsSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import { contentSetDir } from "../lib/content-dir";

type Logger = { warn: (message: string) => void };

export function copyResume(setDir: string, dist: URL, logger: Logger): void {
  const src = join(setDir, "resume.pdf");
  if (!existsSync(src)) {
    logger.warn(
      `content/${basename(setDir)}/resume.pdf is missing; /resume.pdf is left out and resume links are hidden`,
    );
    return;
  }
  copyFileSync(src, join(fileURLToPath(dist), "resume.pdf"));
}

declare const __HAS_RESUME_PDF__: boolean;

/** Gates the header link. Inlined at config time: bundled pages cannot locate the content set. */
export function hasResumePdf(): boolean {
  return __HAS_RESUME_PDF__;
}

export function resumePdf(): AstroIntegration {
  return {
    name: "resume-pdf",
    hooks: {
      "astro:config:setup": ({ updateConfig }) => {
        const present = existsSync(join(contentSetDir(), "resume.pdf"));
        updateConfig({ vite: { define: { __HAS_RESUME_PDF__: JSON.stringify(present) } } });
      },
      "astro:build:done": ({ dir, logger }) => copyResume(contentSetDir(), dir, logger),
    },
  };
}
