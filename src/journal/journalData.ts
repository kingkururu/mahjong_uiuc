/** Games Sunmyoung logs by hand: what the club site doesn't record (riichi, wins, deal-ins, seat). */
import { t } from "../i18n";
import type { Wind } from "../tiles";
import type { ClubGameLink } from "./clubSync";

export type GameSource = "club" | "other";

export interface RiichiOutcomes {
  /** Riichi that ended with this player winning the hand. */
  won: number;
  /** Riichi that ended with this player dealing into someone else's win. */
  dealtIn: number;
  /** Riichi that ended in an exhaustive draw. */
  draw: number;
  /** Riichi where someone else won without this player paying (another player dealt in, or tsumo). */
  otherWon: number;
}

export interface LoggedGame {
  id: string;
  /** "YYYY-MM-DD" */
  date: string;
  source: GameSource;
  /** Starting seat wind (East is the first dealer). */
  seat: Wind;
  place: 1 | 2 | 3 | 4;
  /** Final score on the table. */
  score: number;
  riichi: RiichiOutcomes;
  ronWins: number;
  tsumoWins: number;
  dealIns: number;
  /** Hands in which this player called chi, pon, or an open kan. */
  handsWithCalls: number;
  /** Number of hands in the game, if counted (lets rates be shown per hand). */
  hands: number | null;
  notes: string;
  /** The official club-site result this game is linked to (club games only), if any. */
  clubGame?: ClubGameLink | null;
  /** The full record of a game saved from the live tracker (games logged by hand don't have one). */
  live?: LiveRecord | null;
}

/** Whether a saved hand has what the hand history, charts, and stats read (anything else is damaged). */
function isSavedHand(hand: unknown): boolean {
  const candidate = hand as Partial<SavedHand> | null;
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    typeof candidate.round === "string" &&
    typeof candidate.summary === "string" &&
    fourNumbers(candidate.changes)
  );
}

const fourNumbers = (values: unknown) =>
  Array.isArray(values) && values.length === 4 && values.every((value) => typeof value === "number" && Number.isFinite(value));

/** Whether a live record has everything the log, its details, and the stats read. */
function isLiveRecord(live: LiveRecord): boolean {
  return (
    Array.isArray(live.players) &&
    live.players.length === 4 &&
    live.players.every((name) => typeof name === "string") &&
    fourNumbers(live.scores) &&
    fourNumbers(live.points) &&
    Array.isArray(live.hands) &&
    live.hands.every(isSavedHand)
  );
}

/** A live-tracked game's table and hand history, kept when it's saved to the log. */
export interface LiveRecord {
  /** All four players in seat order (East first); the logged player is at the index of `seat`. */
  players: string[];
  /** Final scores (leftover riichi sticks included) and club points, in seat order. */
  scores: number[];
  points: number[];
  hands: SavedHand[];
}

/** How a hand ended, by seat index. */
export type HandOutcome = { kind: "win"; winner: number; from: number | null } | { kind: "draw" } | { kind: "chonbo"; player: number };

export interface SavedHand {
  round: string;
  honba: number;
  summary: string;
  changes: number[];
  /** Saved since 2026-11-06; older hands have only the summary, which handStats reads instead. */
  dealer?: number;
  riichi?: number[];
  outcome?: HandOutcome;
}

export const SOURCE_LABELS: Record<GameSource, string> = {
  club: "Club (in person)",
  other: "Other",
};

const SOURCES = Object.keys(SOURCE_LABELS) as GameSource[];
const SEATS: Wind[] = ["east", "south", "west", "north"];
const MAX_COUNT = 30;

/** Club points for a logged game: from the live record if there is one (it knows about ties), else from place and score. */
export function clubPoints(game: LoggedGame): number {
  const seatIndex = SEATS.indexOf(game.seat);
  if (game.live && typeof game.live.points[seatIndex] === "number") return game.live.points[seatIndex];
  return (game.score - 25000) / 1000 + [45, 5, -15, -35][game.place - 1];
}

export function riichiTotal(game: LoggedGame): number {
  return game.riichi.won + game.riichi.dealtIn + game.riichi.draw + game.riichi.otherWon;
}

export function newGameId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Problems with a game entry, in plain words; empty if it's fine. */
export function validateGame(game: LoggedGame): string[] {
  const problems: string[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(game.date) || Number.isNaN(Date.parse(game.date))) {
    problems.push(t("Pick the date of the game."));
  }
  if (!SOURCES.includes(game.source)) problems.push(t("Choose where the game was played."));
  if (!SEATS.includes(game.seat)) problems.push(t("Choose your starting seat."));
  if (![1, 2, 3, 4].includes(game.place)) problems.push(t("Choose your final place."));
  if (!Number.isFinite(game.score) || game.score % 100 !== 0 || game.score < -200000 || game.score > 300000) {
    problems.push(t("Enter your final score in hundreds (for example 32400 or -5000)."));
  }
  const counts: [string, number][] = [
    [t("Riichi results"), riichiTotal(game)],
    [t("Ron wins"), game.ronWins],
    [t("Tsumo wins"), game.tsumoWins],
    [t("Deal-ins"), game.dealIns],
    [t("Hands with calls"), game.handsWithCalls],
  ];
  for (const [label, count] of counts) {
    if (!Number.isInteger(count) || count < 0 || count > MAX_COUNT) problems.push(t("{label} should be a whole number from 0 to {max}.", { label, max: MAX_COUNT }));
  }
  if (game.riichi.won > game.ronWins + game.tsumoWins) {
    problems.push(t("Riichi that won can't be more than your total wins."));
  }
  if (game.riichi.dealtIn > game.dealIns) {
    problems.push(t("Riichi that dealt in can't be more than your total deal-ins."));
  }
  if (game.hands !== null) {
    if (!Number.isInteger(game.hands) || game.hands < 1 || game.hands > 40) {
      problems.push(t("Hands played should be a whole number from 1 to 40, or left empty."));
    } else if (game.ronWins + game.tsumoWins + game.dealIns > game.hands) {
      problems.push(t("Wins plus deal-ins can't be more than the number of hands."));
    }
  }
  if (game.notes.length > 1000) problems.push(t("Notes can be at most 1,000 characters."));
  if (game.live && !isLiveRecord(game.live)) {
    problems.push(t("The live-tracker record of this game is damaged."));
  }
  if (game.clubGame && (game.clubGame.date !== game.date || game.clubGame.place !== game.place || game.clubGame.score !== game.score)) {
    problems.push(t("The date, place, and score must match the linked club result. Unlink it to enter different ones."));
  }
  return problems;
}

/** A backup file's contents, checked game by game. */
export function parseBackup(text: string): { games: LoggedGame[]; skipped: number } | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: t("That file isn't a game backup (it isn't valid JSON).") };
  }
  const list = (parsed as { games?: unknown })?.games;
  if (!Array.isArray(list)) {
    return { error: t("That file isn't a game backup from this app.") };
  }
  const games: LoggedGame[] = [];
  let skipped = 0;
  for (const candidate of list) {
    const game = candidate as LoggedGame;
    // Mahjong Soul was dropped as a choice; games logged with it count as "Other".
    if ((game?.source as string) === "mahjong-soul") game.source = "other";
    // Early live-tracker versions saved games ended before any hand with 0 hands; that means "not counted".
    if (game?.hands === 0) game.hands = null;
    const looksRight =
      typeof game?.id === "string" && typeof game.notes === "string" && typeof game.riichi === "object" && game.riichi !== null;
    if (looksRight && validateGame(game).length === 0) games.push(game);
    else skipped += 1;
  }
  return { games, skipped };
}

/** The backup file's text. */
export function backupText(games: LoggedGame[]): string {
  return JSON.stringify({ app: "UIUC Riichi Companion", kind: "game-log", version: 1, exported: new Date().toISOString(), games }, null, 1);
}

/** Adds imported games, skipping any already logged (same id). Newest first. */
export function mergeLoggedGames(current: LoggedGame[], incoming: LoggedGame[]): { games: LoggedGame[]; added: number } {
  const known = new Set(current.map((game) => game.id));
  const fresh = incoming.filter((game) => !known.has(game.id));
  return { games: sortGames([...current, ...fresh]), added: fresh.length };
}

export function sortGames(games: LoggedGame[]): LoggedGame[] {
  return [...games].sort((first, second) => second.date.localeCompare(first.date) || second.id.localeCompare(first.id));
}
