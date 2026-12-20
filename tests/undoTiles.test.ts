// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { clubRules } from "../src/rules";
import { initTileCalculator } from "../src/tileCalculator";
import { parseTiles, tileName } from "../src/tiles";
import { initWaitCalculator } from "../src/waitCalculator";

// jsdom doesn't scroll; picking a winning tile scrolls back up to the hand.
Element.prototype.scrollIntoView = () => {};

function tapTiles(container: HTMLElement, tiles: string): void {
  for (const code of parseTiles(tiles)) {
    const tile = [...container.querySelectorAll<HTMLButtonElement>(".tile-picker .tile")].find((button) => button.getAttribute("aria-label") === tileName(code));
    tile!.click();
  }
}

const handLabels = (container: HTMLElement) =>
  [...container.querySelectorAll(".hand-closed .tile, .wait-strip .tile")].map((tile) => tile.getAttribute("aria-label"));
const undoButton = (container: HTMLElement) => container.querySelector<HTMLButtonElement>(".felt-undo")!;

describe.each([
  ["From tiles", (container: HTMLElement) => initTileCalculator(container, clubRules)],
  ["Winning tiles", (container: HTMLElement) => initWaitCalculator(container, clubRules)],
])("Undo in %s", (_, start) => {
  function setUp() {
    const container = document.createElement("div");
    document.body.append(container);
    start(container);
    return container;
  }

  it("is in the hand display and can't be used before any change", () => {
    const container = setUp();
    expect(container.querySelector(".table-felt .felt-undo")).not.toBeNull();
    expect(undoButton(container).disabled).toBe(true);
    container.remove();
  });

  it("takes back the last tile added", () => {
    const container = setUp();
    tapTiles(container, "123m9p");
    expect(handLabels(container)).toContain("9 pin");
    undoButton(container).click();
    expect(handLabels(container)).toEqual(["1 man", "2 man", "3 man"]);
    undoButton(container).click();
    expect(handLabels(container)).toEqual(["1 man", "2 man"]);
    container.remove();
  });

  it("brings back a tile removed by mistake", () => {
    const container = setUp();
    tapTiles(container, "123m");
    container.querySelector<HTMLButtonElement>(".hand-closed .tile, .wait-strip .tile")!.click();
    expect(handLabels(container)).toEqual(["2 man", "3 man"]);
    undoButton(container).click();
    expect(handLabels(container)).toEqual(["1 man", "2 man", "3 man"]);
    container.remove();
  });

  it("undoes clearing all tiles", () => {
    const container = setUp();
    tapTiles(container, "123m");
    container.querySelector<HTMLButtonElement>("button.reset")!.click();
    expect(handLabels(container)).toEqual([]);
    undoButton(container).click();
    expect(handLabels(container)).toEqual(["1 man", "2 man", "3 man"]);
    container.remove();
  });
});
