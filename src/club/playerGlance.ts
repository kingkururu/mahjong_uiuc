/**
 * "At a glance" for a player page: a few headline stats, each placed among the club's regulars,
 * and a better-or-worse-than-the-club chart sorted from strongest to weakest. Built on
 * compareWithClub, so it uses the same regulars and percentiles as the rest of Club stats.
 */
import { t } from "../i18n";
import { compareWithClub, type ClubComparison, type PlayerRow } from "./clubComparison";

/** The headline stats, shown as big tiles. */
const TILE_METRICS = ["rating", "average-placement", "points-per-game", "first-rate"];

/** Stats in the "vs the club" chart, with labels that say which way is good. */
const BAR_LABELS: Record<string, string> = {
  rating: t("Rating"),
  "upset-rate": t("Beating stronger players"),
  "average-placement": t("Average placement"),
  "points-per-game": t("Club points per game"),
  "first-rate": t("Winning 1st"),
  "top-two-rate": t("Finishing top 2"),
  "fourth-rate": t("Avoiding 4th"),
  "average-score": t("Final score"),
  "bust-rate": t("Avoiding going below 0"),
  "big-win-rate": t("Big wins (50k+)"),
  "recent-form": t("Recent form"),
  spread: t("Steadiness"),
};

export interface GlanceBar extends ClubComparison {
  label: string;
  /** How far from the club's middle, from −0.5 (worse than every regular) to +0.5 (better than all). */
  lean: number;
}

export interface PlayerGlance {
  tiles: ClubComparison[];
  /** Strongest first, weakest last. */
  bars: GlanceBar[];
  /** Fewer games than a regular: the picture could be luck. */
  fewGames: boolean;
}

export function playerGlance(key: string, rows: PlayerRow[], minGames: number): PlayerGlance {
  const comparisons = compareWithClub(key, rows, minGames).filter((comparison) => comparison.betterThan !== null);
  const byId = new Map(comparisons.map((comparison) => [comparison.metric.id, comparison]));
  const tiles = TILE_METRICS.map((id) => byId.get(id)).filter((comparison): comparison is ClubComparison => comparison !== undefined);
  const bars = comparisons
    .filter((comparison) => comparison.metric.id in BAR_LABELS)
    .map((comparison) => ({ ...comparison, label: BAR_LABELS[comparison.metric.id], lean: comparison.betterThan! - 0.5 }))
    .sort((first, second) => second.lean - first.lean);
  const games = rows.find((row) => row.key === key)?.stats.games ?? 0;
  return { tiles, bars, fewGames: games < minGames };
}
