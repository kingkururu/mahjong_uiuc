// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { pieChart, type PieChartOptions } from "../src/club/charts";

const slices = [
  { label: "1st", value: 5, description: "25% · 5 games" },
  { label: "2nd", value: 5, description: "25% · 5 games" },
  { label: "3rd", value: 0, description: "0% · 0 games" },
  { label: "4th", value: 10, description: "50% · 10 games" },
];

function render(selected: number | null, picks: (number | null)[]): HTMLElement {
  const options: PieChartOptions = {
    slices,
    selected,
    onSelect: (index) => picks.push(index),
    center: () => ["20", "games"],
    ariaLabel: "Placements",
  };
  return pieChart(options);
}

describe("pieChart", () => {
  it("draws a slice for each place with games, and a legend row for every place", () => {
    const pie = render(null, []);
    expect(pie.querySelectorAll(".pie-slice")).toHaveLength(3);
    expect(pie.querySelectorAll(".pie-legend-item")).toHaveLength(4);
  });

  it("selects a place when its slice or legend row is clicked", () => {
    const picks: (number | null)[] = [];
    const pie = render(null, picks);
    pie.querySelector('[aria-label^="4th place"]')!.dispatchEvent(new Event("click"));
    pie.querySelectorAll<HTMLButtonElement>(".pie-legend-item")[1].click();
    expect(picks).toEqual([3, 1]);
  });

  it("clears the selection when the selected place is clicked again", () => {
    const picks: (number | null)[] = [];
    const pie = render(0, picks);
    pie.querySelector('[aria-label^="1st place"]')!.dispatchEvent(new Event("click"));
    expect(picks).toEqual([null]);
    // Other slices fade while one is selected.
    expect(pie.querySelector('[aria-label^="4th place"]')!.getAttribute("class")).toContain("pie-dimmed");
  });
});
