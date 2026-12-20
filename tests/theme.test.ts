import { describe, expect, it, vi } from "vitest";

// theme.ts reads the device setting when it loads, so give it a stand-in.
vi.stubGlobal("window", { matchMedia: () => ({ matches: true, addEventListener: () => {} }) });
const { resolveTheme } = await import("../src/theme");

describe("resolveTheme", () => {
  it("keeps Light and Dark whatever the device uses", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("follows the device on Auto", () => {
    expect(resolveTheme("auto", true)).toBe("dark");
    expect(resolveTheme("auto", false)).toBe("light");
  });
});
