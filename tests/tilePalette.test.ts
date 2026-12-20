// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { tilePalette } from "../src/tilePalette";

describe("tilePalette", () => {
  it("shows every tile on one screen, with no tabs to switch", () => {
    // Regression: suit tabs meant clicking between views to find tiles.
    const { element } = tilePalette(() => {});
    expect(element.querySelectorAll("[role=tab]")).toHaveLength(0);
    const rows = [...element.querySelectorAll<HTMLElement>(".tile-picker-row")];
    expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual(["Man tiles", "Pin tiles", "Sou tiles", "Honors tiles"]);
    expect(rows.every((row) => !row.hidden)).toBe(true);
    expect(element.querySelectorAll("button.tile")).toHaveLength(37);
  });

  it("picks the tapped tile, drawn as a picture", () => {
    const onPick = vi.fn();
    const { element } = tilePalette(onPick);
    const redFivePin = element.querySelector<HTMLButtonElement>("button[aria-label='Red 5 pin']")!;
    expect(redFivePin.querySelector("svg.tile-art")).not.toBeNull();
    redFivePin.click();
    expect(onPick).toHaveBeenCalledWith("0p");
  });
});
