import { describe, expect, it } from "vitest";
import { pdfFileName } from "../src/club/pdfExport";

describe("pdfFileName", () => {
  // Local noon, so the date is Oct 14 in any time zone.
  const date = new Date(2026, 9, 14, 12);

  it("names the file after what's on screen and the date", () => {
    expect(pdfFileName("jejudocarrot + JejudoCarrotWhiteOvO", date)).toBe("riichi-jejudocarrot-jejudocarrotwhiteovo-2026-10-14.pdf");
    expect(pdfFileName("Leaderboards", date)).toBe("riichi-leaderboards-2026-10-14.pdf");
  });

  it("keeps Chinese names readable", () => {
    expect(pdfFileName("甲鱼爹", date)).toBe("riichi-甲鱼爹-2026-10-14.pdf");
  });

  it("uses the local date late in the evening", () => {
    // 11 pm on Oct 14 is already Oct 15 in UTC for Central time; the file should still say Oct 14.
    expect(pdfFileName("Leaderboards", new Date(2026, 9, 14, 23, 30))).toBe("riichi-leaderboards-2026-10-14.pdf");
  });

  it("falls back to 'club' when nothing is left", () => {
    expect(pdfFileName("🐰", date)).toBe("riichi-club-2026-10-14.pdf");
  });
});
