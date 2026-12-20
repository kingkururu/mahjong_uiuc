// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clubRules } from "../src/rules";
import { initScoreChart } from "../src/scoreChart";

describe("score chart", () => {
  it("shows ron and tsumo payments for each han and fu", () => {
    const container = document.createElement("div");
    initScoreChart(container, clubRules);
    const cells = [...container.querySelectorAll("table.chart td")].map((cell) => cell.textContent);
    // Non-dealer 3 han 30 fu: 3,900 ron, 1,000 / 2,000 tsumo.
    expect(cells.some((text) => text?.includes("3,900") && text.includes("1,000/2,000"))).toBe(true);
  });

  it("doesn't share class names with the line charts", () => {
    // Regression: the chart's container used "chart-area", the line charts' faint fill (opacity 0.1),
    // so the whole score chart was drawn almost invisible.
    const container = document.createElement("div");
    initScoreChart(container, clubRules);
    const used = new Set([...container.querySelectorAll("*")].flatMap((element) => [...element.classList]));
    const lineChartClasses = [...readFileSync("src/club/charts.ts", "utf8").matchAll(/class: "([^"]+)"/g)].flatMap(([, names]) =>
      names.split(" ").filter((name) => !name.includes("$")),
    );
    expect(lineChartClasses).toContain("chart-area");
    expect(lineChartClasses.filter((name) => used.has(name))).toEqual([]);
  });
});
