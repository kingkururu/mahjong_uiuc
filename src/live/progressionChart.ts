/** The score progression chart, shared by the live game and the details of games saved from it. */
import { datedLineChart, type DatedSeries } from "../club/charts";
import { t } from "../i18n";
import { create } from "../ui";
import { STARTING_SCORE, type ProgressionPoint } from "./liveGame";

const thousands = (value: number) => Math.round(value).toLocaleString("en-US");

/**
 * A line per player. `me` (if any) is the ink line drawn on top; the others get blue, orange, and green.
 * Returns a hint instead of a chart until there's at least one hand.
 */
export function progressionChart(players: string[], points: ProgressionPoint[], me: number | null): HTMLElement {
  if (points.length < 2) return create("p", "hint", t("The chart starts after the first hand."));
  const colors = ["series-1", "series-2", "series-3"] as const;
  let nextColor = 0;
  const highlighted = me ?? 0;
  const series: DatedSeries[] = players.map((name, seat) => ({
    name: name + (seat === me ? ` (${t("you")})` : ""),
    colorClass: seat === highlighted ? "series-ink" : colors[nextColor++],
    points: points.map((point, index) => ({ x: index, y: point.scores[seat], tooltip: thousands(point.scores[seat]) })),
  }));
  // Highlighted player last, so their line is drawn on top.
  series.sort((first, second) => Number(first.colorClass === "series-ink") - Number(second.colorClass === "series-ink"));
  const last = points[points.length - 1].scores;
  const wrapper = create("div", "progression");
  wrapper.append(
    create("p", "hint", t("Everyone's score after each hand. Hover or touch to see the scores at any point; the dashed line is the 25,000 start.")),
    datedLineChart({
      series,
      formatDate: (index) => points[Math.max(0, Math.min(points.length - 1, Math.round(index)))].label,
      // Fit the scale to the scores (rounded out to round numbers), rather than starting at 0.
      domain: [Math.min(...points.flatMap((point) => point.scores)), Math.max(...points.flatMap((point) => point.scores))],
      reference: STARTING_SCORE,
      ariaLabel: t("Score progression: {scores}", { scores: players.map((name, seat) => `${name} ${thousands(last[seat])}`).join(t(", ")) }),
    }),
  );
  return wrapper;
}
