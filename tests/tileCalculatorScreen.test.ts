// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { clubRules } from "../src/rules";
import { initTileCalculator } from "../src/tileCalculator";
import { parseTiles, tileName } from "../src/tiles";

/** Taps palette tiles to build the hand (the palette adds to the hand by default). */
function tapTiles(container: HTMLElement, tiles: string): void {
  for (const code of parseTiles(tiles)) {
    const tile = [...container.querySelectorAll<HTMLButtonElement>(".palette .tile")].find((button) => button.getAttribute("aria-label") === tileName(code));
    tile!.click();
  }
}

// jsdom doesn't scroll; picking a winning tile scrolls back up to the hand.
Element.prototype.scrollIntoView = () => {};

describe("From tiles: winning tiles", () => {
  it("lists the winning tiles with scores once the hand is full, and scores the one you pick", () => {
    const container = document.createElement("div");
    document.body.append(container);
    initTileCalculator(container, clubRules);
    const waitsCard = () => [...container.querySelectorAll<HTMLElement>("section.card")].find((card) => card.querySelector("h2")?.textContent === "Winning tiles")!;

    tapTiles(container, "123m456p23789s9p");
    // 12 tiles: not full yet, so no waits.
    expect(waitsCard().hidden).toBe(true);
    tapTiles(container, "9p");
    expect(waitsCard().hidden).toBe(false);
    const rows = [...waitsCard().querySelectorAll(".wait-row")];
    expect(rows.map((row) => row.querySelector(".wait-name")!.textContent)).toEqual(["1 sou", "4 sou"]);
    // Default situation: non-dealer (South seat), no riichi, ron: pinfu, 1 han 30 fu = 1,000.
    expect(rows[0].textContent).toContain("1,000");

    rows[1].querySelector<HTMLButtonElement>(".wait-pick")!.click();
    expect(waitsCard().hidden).toBe(true);
    expect(container.querySelector(".result-bar")!.textContent).toContain("1,000");
    expect(container.querySelector(".status")!.textContent).toContain("Winning tile: 4 sou");
    container.remove();
  });

  it("says when the full hand isn't one tile from winning", () => {
    const container = document.createElement("div");
    initTileCalculator(container, clubRules);
    tapTiles(container, "159m159p159s1234z");
    expect(container.textContent).toContain("Not tenpai");
  });
});
