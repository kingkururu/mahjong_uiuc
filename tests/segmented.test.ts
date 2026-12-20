// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { buildSegmented } from "../src/ui";

describe("buildSegmented", () => {
  // Regression: two groups with the same label (e.g. "Round wind" in From tiles and Winning tiles)
  // shared one radio name, so choosing in one cleared the other.
  it("keeps groups with the same label independent", () => {
    const first = document.createElement("div");
    const second = document.createElement("div");
    document.body.append(first, second);
    const options = [
      { value: "east", label: "East" },
      { value: "south", label: "South" },
    ];
    let a = "east";
    let b = "east";
    const refreshA = buildSegmented(first, "Round wind", options, () => a, (value) => (a = value), () => refreshA());
    const refreshB = buildSegmented(second, "Round wind", options, () => b, (value) => (b = value), () => refreshB());
    refreshA();
    refreshB();
    const southB = second.querySelectorAll<HTMLInputElement>("input")[1];
    southB.checked = true;
    southB.dispatchEvent(new Event("change"));
    expect(b).toBe("south");
    expect(first.querySelectorAll<HTMLInputElement>("input")[0].checked).toBe(true);
    first.remove();
    second.remove();
  });
});
