// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { placementBars } from "../src/club/placementBars";

const rows = [
  { label: "1st game of the day", games: 20, averagePlacement: 3.1 },
  { label: "2nd game", games: 18, averagePlacement: 2.5 },
  { label: "3rd game", games: 10, averagePlacement: 1.6 },
  { label: "4th game or later", games: 0, averagePlacement: 0 },
];

function render() {
  const chart = placementBars(rows, 2.5);
  return [...chart.querySelectorAll<HTMLElement>(".pbar-row")];
}

describe("placementBars", () => {
  it("shows one row per situation with its games and average placement", () => {
    const shown = render();
    expect(shown).toHaveLength(4);
    expect(shown[0].textContent).toContain("1st game of the day");
    expect(shown[0].textContent).toContain("20 games");
    expect(shown[0].textContent).toContain("3.10");
  });

  it("draws a longer bar for a better placement (1st fills it, 4th leaves it empty)", () => {
    const widths = render().map((row) => row.querySelector<HTMLElement>(".pbar-fill")?.style.width);
    expect(widths.slice(0, 3)).toEqual(["30%", "50%", "80%"]);
  });

  it("colors situations better or worse than the player's own average", () => {
    const [worse, same, better] = render();
    expect(worse.classList.contains("pbar-worse")).toBe(true);
    expect(same.classList.contains("pbar-worse") || same.classList.contains("pbar-better")).toBe(false);
    expect(better.classList.contains("pbar-better")).toBe(true);
  });

  it("shows no bar for a situation without games", () => {
    const empty = render()[3];
    expect(empty.querySelector(".pbar-fill")).toBeNull();
    expect(empty.textContent).toContain("—");
  });
});
