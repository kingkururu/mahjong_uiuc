/** Stats from games Sunmyoung logged: riichi results, wins and deal-ins, and placement by seat. */
import { progressionPoints } from "../live/liveGame";
import { WINDS, type Wind } from "../tiles";
import { riichiTotal, type LoggedGame } from "./journalData";

export interface JournalStats {
  games: number;
  averagePlacement: number;
  averageScore: number;
  riichi: { total: number; perGame: number; won: number; dealtIn: number; draw: number; otherWon: number };
  wins: { total: number; perGame: number; ron: number; tsumo: number };
  dealIns: { total: number; perGame: number };
  /** Rates per hand, from only the games where hands were counted (null if none were). */
  perHand: { games: number; hands: number; winRate: number; dealInRate: number; riichiRate: number } | null;
  bySeat: { seat: Wind; games: number; averagePlacement: number | null }[];
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

export function journalStats(games: LoggedGame[]): JournalStats {
  const count = Math.max(1, games.length);
  const riichi = {
    won: sum(games.map((game) => game.riichi.won)),
    dealtIn: sum(games.map((game) => game.riichi.dealtIn)),
    draw: sum(games.map((game) => game.riichi.draw)),
    otherWon: sum(games.map((game) => game.riichi.otherWon)),
  };
  const riichiCount = sum(games.map(riichiTotal));
  const ron = sum(games.map((game) => game.ronWins));
  const tsumo = sum(games.map((game) => game.tsumoWins));
  const dealIns = sum(games.map((game) => game.dealIns));

  const counted = games.filter((game) => game.hands !== null);
  const hands = sum(counted.map((game) => game.hands!));
  const perHand =
    hands === 0
      ? null
      : {
          games: counted.length,
          hands,
          winRate: sum(counted.map((game) => game.ronWins + game.tsumoWins)) / hands,
          dealInRate: sum(counted.map((game) => game.dealIns)) / hands,
          riichiRate: sum(counted.map(riichiTotal)) / hands,
        };

  return {
    games: games.length,
    averagePlacement: sum(games.map((game) => game.place)) / count,
    averageScore: sum(games.map((game) => game.score)) / count,
    riichi: { total: riichiCount, perGame: riichiCount / count, ...riichi },
    wins: { total: ron + tsumo, perGame: (ron + tsumo) / count, ron, tsumo },
    dealIns: { total: dealIns, perGame: dealIns / count },
    perHand,
    bySeat: WINDS.map((seat) => {
      const inSeat = games.filter((game) => game.seat === seat);
      return {
        seat,
        games: inSeat.length,
        averagePlacement: inSeat.length === 0 ? null : sum(inSeat.map((game) => game.place)) / inSeat.length,
      };
    }),
  };
}

/** One point of the average progression: a moment in the game, as a share of the way through it. */
export interface AverageProgressionPoint {
  /** 0 = start, 1 = end of the game. */
  progress: number;
  /** Your average score over all live-tracked games. */
  me: number;
  /** The three opponents' average score over all live-tracked games. */
  opponents: number;
  /** The compared player's average over the games they played (null when nobody is compared). */
  compare: number | null;
}

/** Points along a game, every 10% from start to end. */
const PROGRESS_STEPS = 10;

/** A game's scores at `progress` (0 to 1) through it, read off its hand-by-hand scores in between hands. */
function scoresAt(points: { scores: number[] }[], progress: number): number[] {
  const position = progress * (points.length - 1);
  const before = Math.floor(position);
  const after = Math.min(points.length - 1, before + 1);
  const between = position - before;
  return points[before].scores.map((score, seat) => score + (points[after].scores[seat] - score) * between);
}

/**
 * Average scores through a game, from games saved from the live tracker (the only ones with
 * hand-by-hand scores). Games have different numbers of hands, so each game is measured from its start
 * to its end, and the averages are taken at the same share of the way through. You and your opponents
 * use every tracked game, so your line doesn't change with `compareWith`; the compared player uses
 * the games they played. Empty if there are no tracked games.
 */
export function averageProgression(games: LoggedGame[], compareWith: string | null = null): AverageProgressionPoint[] {
  const tracked = games.filter((game) => game.live && game.live.hands.length > 0);
  if (tracked.length === 0) return [];
  const average = (values: number[]) => sum(values) / values.length;
  return Array.from({ length: PROGRESS_STEPS + 1 }, (_, step) => {
    const progress = step / PROGRESS_STEPS;
    const me: number[] = [];
    const opponents: number[] = [];
    const compare: number[] = [];
    for (const game of tracked) {
      const mySeat = WINDS.indexOf(game.seat);
      const scores = scoresAt(progressionPoints(game.live!.hands), progress);
      me.push(scores[mySeat]);
      opponents.push((sum(scores) - scores[mySeat]) / 3);
      const compareSeat = compareWith === null ? -1 : game.live!.players.findIndex((name, seat) => seat !== mySeat && name === compareWith);
      if (compareSeat >= 0) compare.push(scores[compareSeat]);
    }
    return { progress, me: average(me), opponents: average(opponents), compare: compare.length > 0 ? average(compare) : null };
  });
}

/** Players you've played in games saved from the live tracker, most games first (for "Compare with"). */
export function liveOpponents(games: LoggedGame[]): { name: string; games: number }[] {
  const counts = new Map<string, number>();
  for (const game of games) {
    if (!game.live || game.live.hands.length === 0) continue;
    const mySeat = WINDS.indexOf(game.seat);
    for (const name of new Set(game.live.players.filter((_, seat) => seat !== mySeat))) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => ({ name, games: count })).sort((first, second) => second.games - first.games || first.name.localeCompare(second.name));
}
