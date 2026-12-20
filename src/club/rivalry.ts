/**
 * A deeper look at two players who share tables: who has led over time, whether the ratings saw
 * their results coming, how their places pair up, and how each does with the other at the table
 * compared with without.
 */
import { placements, seatKey, type ClubGame } from "./clubData";
import { expectedAbove, ratingsBefore } from "./ratings";

export interface Rivalry {
  /** Games together, oldest first. */
  meetings: { date: string; firstPlace: number; secondPlace: number }[];
  /** After each meeting: first's finishes above second minus second's above first. */
  runningLead: number[];
  /** How often first finished above second (a tie counts half), and how often the ratings before each game expected it. */
  firstAboveShare: number;
  expectedFirstAboveShare: number;
  /** grid[a][b]: games where first finished a+1 and second b+1. */
  grid: number[][];
  /** Each player's average place with the other at the table, and in their other games (null with none). */
  first: WithWithout;
  second: WithWithout;
}

export interface WithWithout {
  together: number;
  apart: number | null;
  apartGames: number;
}

const average = (values: number[]) => (values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length);

export function rivalry(firstKey: string, secondKey: string, games: ClubGame[]): Rivalry | null {
  const ordered = games.map((game, index) => ({ game, index })).sort((a, b) => a.game.date.localeCompare(b.game.date) || a.index - b.index);
  const meetings: Rivalry["meetings"] = [];
  const grid = [0, 1, 2, 3].map(() => [0, 0, 0, 0]);
  const runningLead: number[] = [];
  let lead = 0;
  let firstAbove = 0;
  let expected = 0;
  const firstApart: number[] = [];
  const secondApart: number[] = [];
  for (const { game } of ordered) {
    const keys = game.seats.map(seatKey);
    const firstSeat = keys.indexOf(firstKey);
    const secondSeat = keys.indexOf(secondKey);
    if (firstSeat === -1 && secondSeat === -1) continue;
    const places = placements(game.seats.map((seat) => seat.score));
    if (firstSeat === -1 || secondSeat === -1) {
      if (firstSeat !== -1) firstApart.push(places[firstSeat]);
      if (secondSeat !== -1) secondApart.push(places[secondSeat]);
      continue;
    }
    const firstPlace = places[firstSeat];
    const secondPlace = places[secondSeat];
    meetings.push({ date: game.date, firstPlace, secondPlace });
    grid[firstPlace - 1][secondPlace - 1] += 1;
    lead += Math.sign(secondPlace - firstPlace);
    runningLead.push(lead);
    firstAbove += firstPlace < secondPlace ? 1 : firstPlace === secondPlace ? 0.5 : 0;
    const before = ratingsBefore(games, game);
    expected += expectedAbove(before[firstSeat], before[secondSeat]);
  }
  if (meetings.length === 0) return null;
  const count = meetings.length;
  return {
    meetings,
    runningLead,
    firstAboveShare: firstAbove / count,
    expectedFirstAboveShare: expected / count,
    grid,
    first: { together: average(meetings.map((meeting) => meeting.firstPlace))!, apart: average(firstApart), apartGames: firstApart.length },
    second: { together: average(meetings.map((meeting) => meeting.secondPlace))!, apart: average(secondApart), apartGames: secondApart.length },
  };
}
