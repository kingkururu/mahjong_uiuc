import { existsSync, readdirSync } from "node:fs";
import { defineConfig } from "vitest/config";

/** Semesters downloaded into club-data/ (e.g. ["fa25", "fa26"]); the published site fetches their files. */
const clubSemesters = existsSync("club-data")
  ? readdirSync("club-data")
      .filter((file) => file.endsWith(".json"))
      .map((file) => file.replace(/\.json$/, ""))
  : [];

// Relative base so the built site works from a GitHub Pages subpath.
export default defineConfig({
  base: "./",
  resolve: {
    // jsPDF can optionally load html2canvas; point it at html2canvas-pro, which the PDF export already
    // uses, so the site doesn't ship two copies of the same library.
    alias: { html2canvas: "html2canvas-pro" },
  },
  define: {
    __CLUB_SEMESTERS__: JSON.stringify(clubSemesters),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  test: {
    setupFiles: ["tests/setup.ts"],
  },
});
