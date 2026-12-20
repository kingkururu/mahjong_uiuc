// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { initManualCalculator } from "../src/manualCalculator";
import { clubRules } from "../src/rules";

/** The From yaku panel from the real page, so the test uses the same markup the app does. */
function loadPanel(): void {
  const html = readFileSync("index.html", "utf8");
  const panel = html.slice(html.indexOf('<div id="manual-panel"'), html.indexOf('<div id="chart-panel"'));
  document.body.innerHTML = panel;
  document.getElementById("manual-panel")!.hidden = false;
  initManualCalculator(clubRules);
}

const chip = (name: string) => [...document.querySelectorAll<HTMLLabelElement>(".yaku-row")].find((row) => row.querySelector(".yaku-name")!.textContent === name)!;
const tap = (name: string) => chip(name).querySelector("input")!.click();

describe("the From yaku calculator", () => {
  beforeEach(loadPanel);

  it("shows yaku as chips with a han badge, and explains one only when asked", () => {
    const riichi = chip("Riichi");
    expect(riichi.className).toContain("yaku-tier-1");
    const item = riichi.closest(".yaku-item")!;
    const description = item.querySelector<HTMLElement>(".yaku-description")!;
    expect(description.hidden).toBe(true);
    item.querySelector<HTMLButtonElement>(".yaku-info")!.click();
    expect(description.hidden).toBe(false);
  });

  it("fills the han meter toward the next limit as yaku are tapped", () => {
    tap("Riichi");
    expect(document.querySelector(".han-meter-text")!.textContent).toBe("1 han · 4 more for Mangan");
    tap("Tanyao");
    tap("Pinfu");
    expect(document.querySelector(".han-meter-text")!.textContent).toBe("3 han · 2 more for Mangan");
    expect(document.querySelectorAll(".han-meter-mark")).toHaveLength(5);
  });

  it("picks fu with big buttons, and locks them when the yaku fix the fu", () => {
    tap("Riichi");
    const fu40 = document.querySelector<HTMLButtonElement>('.fu-option[data-fu="40"]')!;
    fu40.click();
    expect(fu40.getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(".result-total-points")!.textContent).toBe("1,300");
    // Pinfu by ron is always 30 fu: the other values can't be picked.
    tap("Pinfu");
    expect(document.querySelector<HTMLButtonElement>('.fu-option[data-fu="30"]')!.getAttribute("aria-pressed")).toBe("true");
    expect(fu40.disabled).toBe(true);
  });

  it("shows the total big, with the limit as a pill and each payment", () => {
    tap("Riichi");
    tap("Tanyao");
    tap("Pinfu");
    tap("Iipeikou");
    tap("Sanshoku Doujun");
    expect(document.querySelector(".result-limit")!.textContent).toBe("Haneman");
    expect(document.querySelector(".result-total-points")!.textContent).toBe("12,000");
    expect(document.querySelectorAll(".result-payment")).toHaveLength(1);
  });
});
