/**
 * Who to play with and who to watch out for: for each regular opponent, how the player does with
 * them at the table compared with their own average, how that opponent plays in those games, and
 * what to do about it.
 */
import { t } from "../i18n";
import type { ClubGame } from "./clubData";
import { playerStats } from "./clubStats";
import { luckCheck, type LuckCheck } from "./playerAdvice";

export interface OpponentNote {
  key: string;
  name: string;
  games: number;
  /** The player's average placement with this opponent at the table. */
  averagePlacement: number;
  /** The player's club points per game with this opponent at the table. */
  pointsPerGame: number;
  /** Games where the player finished above / below this opponent. */
  above: number;
  below: number;
  /** Plain-language reading of the matchup, then what to do about it. */
  text: string;
  tip: string;
  luck: LuckCheck;
}

export interface OpponentAdvice {
  /** Opponents the player does better with, biggest gap first. */
  playWith: OpponentNote[];
  /** Opponents the player does worse with, biggest gap first. */
  watchOut: OpponentNote[];
}

/** Games together before an opponent can be judged. */
export const MIN_GAMES_TOGETHER = 8;
/** A gap in average placement (in places) worth pointing out. */
const NOTABLE_GAP = 0.25;
const MAX_NOTES = 3;
/** An opponent who takes 1st this often in shared games is a strong attacker at that table. */
const ATTACKER_FIRST_RATE = 0.35;
/** An opponent who goes below 0 this often in shared games is giving away points. */
const GIVER_BUST_RATE = 0.12;

const place = (value: number) => value.toFixed(2);
const percent = (share: number) => `${Math.round(share * 100)}%`;
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

export function opponentAdvice(key: string, games: ClubGame[]): OpponentAdvice {
  const stats = playerStats(key, games);
  if (stats.games === 0) return { playWith: [], watchOut: [] };
  const overall = stats.averagePlacement;
  const overallPointsPerGame = stats.totalPoints / stats.games;
  const overallFourthRate = stats.placementCounts[3] / stats.games;

  // Every shared game, grouped by opponent.
  const byOpponent = new Map<string, { name: string; games: typeof stats.timeline; theirPlaces: number[]; theirScores: number[] }>();
  for (const game of stats.timeline) {
    for (const opponent of game.opponents) {
      const entry = byOpponent.get(opponent.key) ?? { name: opponent.name, games: [], theirPlaces: [], theirScores: [] };
      entry.games.push(game);
      entry.theirPlaces.push(opponent.place);
      entry.theirScores.push(opponent.score);
      byOpponent.set(opponent.key, entry);
    }
  }

  const notes: (OpponentNote & { gap: number })[] = [];
  for (const [opponentKey, entry] of byOpponent) {
    const count = entry.games.length;
    if (count < MIN_GAMES_TOGETHER || count >= stats.games) continue;
    const myPlaces = entry.games.map((game) => game.place);
    const averagePlacement = average(myPlaces);
    const gap = averagePlacement - overall;
    if (Math.abs(gap) < NOTABLE_GAP) continue;
    const pointsPerGame = average(entry.games.map((game) => game.points));
    const above = entry.games.filter((game, index) => game.place < entry.theirPlaces[index]).length;
    const below = entry.games.filter((game, index) => game.place > entry.theirPlaces[index]).length;
    const theirFirstRate = entry.theirPlaces.filter((placeNumber) => placeNumber === 1).length / count;
    const theirBustRate = entry.theirScores.filter((score) => score < 0).length / count;
    const myFourthRate = myPlaces.filter((placeNumber) => placeNumber === 4).length / count;

    const reading = t("With {name}: average placement {value} over {games} games (vs {overall} overall), {points} club points per game (vs {usual}). You finished above them {above} times and below {below} times.", {
      name: entry.name,
      value: place(averagePlacement),
      games: count,
      overall: place(overall),
      points: pointsPerGame.toFixed(1),
      usual: overallPointsPerGame.toFixed(1),
      above,
      below,
    });

    let tip: string;
    if (gap < 0) {
      tip =
        theirBustRate >= GIVER_BUST_RATE
          ? t("{name} goes below 0 in {rate} of your games together, so there are points to take: push for value with riichi and dora when you're ahead.", { name: entry.name, rate: percent(theirBustRate) })
          : t("Tables with {name} suit you. When you can choose a table, sit with them.", { name: entry.name });
    } else if (theirFirstRate >= ATTACKER_FIRST_RATE) {
      tip = t("{name} takes 1st in {rate} of your games together. Treat their riichi and big calls as dangerous, fold more often, and aim for 2nd rather than chasing 1st.", { name: entry.name, rate: percent(theirFirstRate) });
    } else if (myFourthRate >= overallFourthRate + 0.1) {
      tip = t("You finish 4th in {rate} of games with {name} (vs {usual} overall). Avoiding 4th matters most here: play safer once you're in 3rd late in the game.", { name: entry.name, rate: percent(myFourthRate), usual: percent(overallFourthRate) });
    } else {
      tip = t("Look back through your games with {name} under Who they play with to see which hands went wrong.", { name: entry.name });
    }

    notes.push({
      key: opponentKey,
      name: entry.name,
      games: count,
      averagePlacement,
      pointsPerGame,
      above,
      below,
      text: reading,
      tip,
      luck: luckCheck({ games: count, averagePlacement }, overall, stats.placementSpread, stats.games),
      gap,
    });
  }

  const byGap = (first: { gap: number; games: number }, second: { gap: number; games: number }) => Math.abs(second.gap) - Math.abs(first.gap) || second.games - first.games;
  const strip = ({ gap: _gap, ...note }: OpponentNote & { gap: number }): OpponentNote => note;
  return {
    playWith: notes.filter((note) => note.gap < 0).sort(byGap).slice(0, MAX_NOTES).map(strip),
    watchOut: notes.filter((note) => note.gap > 0).sort(byGap).slice(0, MAX_NOTES).map(strip),
  };
}
