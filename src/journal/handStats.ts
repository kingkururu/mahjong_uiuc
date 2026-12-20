/**
 * Stats from the hands of live-tracked games: where your points come from and go, your average
 * win against your average deal-in, dealer against non-dealer, and what cost you each 4th place.
 * Games saved since 2026-11-06 keep each hand's dealer and result; for older ones they are read
 * back from the hand's summary text and round name.
 */
import { WINDS } from "../tiles";
import type { HandOutcome, LoggedGame, SavedHand } from "./journalData";

export interface SeatSplit {
  hands: number;
  wins: number;
  dealIns: number;
  /** Your average score change per hand. */
  averageChange: number;
}

export type LossKind = "deal-in" | "tsumo" | "ron" | "draw" | "chonbo";

export interface FourthPlaceLoss {
  date: string;
  round: string;
  kind: LossKind;
  /** Who won the hand, for deal-ins and tsumo. */
  against: string | null;
  loss: number;
}

export interface HandStats {
  games: number;
  /** Hands played (chonbo hands are replayed, so they don't count). */
  hands: number;
  /** Your score changes added up by how each hand ended. */
  points: { wins: number; dealIns: number; othersTsumo: number; othersRon: number; draws: number; chonbo: number };
  wins: number;
  dealIns: number;
  /** Average points gained per win, and lost per deal-in (as a positive number); null without any. */
  averageWin: number | null;
  averageDealIn: number | null;
  asDealer: SeatSplit;
  asNonDealer: SeatSplit;
  /** For each 4th place, the hand that cost the most. */
  fourths: FourthPlaceLoss[];
  /** 4th places whose biggest loss was a deal-in of a mangan (8,000) or more. */
  bigDealInFourths: number;
  /** Hands whose result couldn't be read from an older summary. */
  unread: number;
}

export const MANGAN_LOSS = 8000;

/** The English template and its translations, so summaries saved in any language can be read. */
/**
 * The hand summary sentences in Japanese, Korean, and Chinese, copied from translations/live.ts so
 * reading old summaries doesn't pull every translation into the app's first download (a test keeps
 * the two in step).
 */
export const SUMMARY_TEMPLATES: Record<string, string[]> = {
  "{winner} ron from {loser}: {value}, +{points}": ["{winner} {loser}からロン：{value}、+{points}", "{winner} {loser}에게 론: {value}, +{points}", "{winner} 荣和{loser}：{value}，+{points}"],
  "{winner} tsumo: {value}, +{points}": ["{winner} ツモ：{value}、+{points}", "{winner} 쯔모: {value}, +{points}", "{winner} 自摸：{value}，+{points}"],
  "Draw ({who})": ["流局（{who}）", "유국 ({who})", "流局（{who}）"],
  "Chonbo by {name}: pays {points} to each player; hand replayed": ["{name}のチョンボ：各自に{points}点支払い、局はやり直し", "{name}의 촌보: 각자에게 {points}점 지불, 국 다시 진행", "{name}错和：向每家支付{points}点，本局重打"],
};

function templates(english: string): string[] {
  return [english, ...(SUMMARY_TEMPLATES[english] ?? [])];
}

/** The part of a template before `{stop}`, with names filled in. */
function prefix(template: string, stop: string, names: Record<string, string>): string {
  return template.split(stop)[0].replace(/\{(\w+)\}/g, (match, name: string) => names[name] ?? match);
}

/** How an older hand ended, read from its summary; null if it can't be read. */
export function readOutcome(players: string[], hand: SavedHand): HandOutcome | null {
  const startsWith = (english: string, stop: string, names: Record<string, string>) =>
    templates(english).some((template) => hand.summary.startsWith(prefix(template, stop, names)));
  const seats = players.map((_, seat) => seat);
  // The winner is always the seat that gained the most, which also settles names that are prefixes of each other.
  const gained = (seat: number) => hand.changes[seat] > 0 && hand.changes[seat] === Math.max(...hand.changes);
  for (const winner of seats.filter(gained)) {
    for (const from of seats.filter((seat) => seat !== winner)) {
      if (startsWith("{winner} ron from {loser}: {value}, +{points}", "{value}", { winner: players[winner], loser: players[from] })) {
        return { kind: "win", winner, from };
      }
    }
    if (startsWith("{winner} tsumo: {value}, +{points}", "{value}", { winner: players[winner] })) return { kind: "win", winner, from: null };
  }
  if (startsWith("Draw ({who})", "{who}", {})) return { kind: "draw" };
  for (const player of seats) {
    if (startsWith("Chonbo by {name}: pays {points} to each player; hand replayed", "{points}", { name: players[player] })) return { kind: "chonbo", player };
  }
  return null;
}

/** The dealer's seat: saved, or from the round's number ("East 3" or "東3局" is the third seat). */
export function dealerOf(hand: SavedHand): number | null {
  if (typeof hand.dealer === "number") return hand.dealer;
  const number = Number(hand.round.match(/\d+/)?.[0]);
  return number >= 1 && number <= 4 ? number - 1 : null;
}

const average = (total: number, count: number) => (count === 0 ? null : total / count);

export function handStats(games: LoggedGame[]): HandStats | null {
  const tracked = games.filter((game) => game.live && game.live.players.length === 4 && game.live.hands.length > 0);
  if (tracked.length === 0) return null;

  const points = { wins: 0, dealIns: 0, othersTsumo: 0, othersRon: 0, draws: 0, chonbo: 0 };
  const split = () => ({ hands: 0, wins: 0, dealIns: 0, total: 0 });
  const asDealer = split();
  const asNonDealer = split();
  const fourths: FourthPlaceLoss[] = [];
  let hands = 0;
  let wins = 0;
  let dealIns = 0;
  let unread = 0;

  for (const game of tracked) {
    const live = game.live!;
    const me = WINDS.indexOf(game.seat);
    let biggestLoss: FourthPlaceLoss | null = null;
    for (const hand of live.hands) {
      // Damaged hands are rejected when games load; skip any that get here rather than crash the screen.
      if (!hand || !Array.isArray(hand.changes) || typeof hand.summary !== "string") {
        unread += 1;
        continue;
      }
      const outcome = hand.outcome ?? readOutcome(live.players, hand);
      const change = hand.changes[me] ?? 0;
      if (!outcome) {
        unread += 1;
        continue;
      }
      if (outcome.kind === "chonbo") {
        points.chonbo += change;
        continue;
      }
      hands += 1;
      const iWon = outcome.kind === "win" && outcome.winner === me;
      const iDealtIn = outcome.kind === "win" && outcome.from === me;
      // How you lost points in this hand; null when you won it.
      let kind: LossKind | null;
      if (outcome.kind === "draw") {
        points.draws += change;
        kind = "draw";
      } else if (iWon) {
        points.wins += change;
        wins += 1;
        kind = null;
      } else if (iDealtIn) {
        points.dealIns += change;
        dealIns += 1;
        kind = "deal-in";
      } else if (outcome.from === null) {
        points.othersTsumo += change;
        kind = "tsumo";
      } else {
        points.othersRon += change;
        kind = "ron";
      }

      const dealer = dealerOf(hand);
      if (dealer !== null) {
        const side = dealer === me ? asDealer : asNonDealer;
        side.hands += 1;
        side.total += change;
        if (iWon) side.wins += 1;
        if (iDealtIn) side.dealIns += 1;
      }

      if (game.place === 4 && kind && change < 0 && (!biggestLoss || -change > biggestLoss.loss)) {
        const against = outcome.kind === "win" && (iDealtIn || outcome.from === null) ? live.players[outcome.winner] : null;
        biggestLoss = { date: game.date, round: hand.round, kind, against, loss: -change };
      }
    }
    if (biggestLoss) fourths.push(biggestLoss);
  }

  const finish = (side: ReturnType<typeof split>): SeatSplit => ({
    hands: side.hands,
    wins: side.wins,
    dealIns: side.dealIns,
    averageChange: side.hands === 0 ? 0 : side.total / side.hands,
  });
  const averageDealIn = average(-points.dealIns, dealIns);
  return {
    games: tracked.length,
    hands,
    points,
    wins,
    dealIns,
    averageWin: average(points.wins, wins),
    averageDealIn,
    asDealer: finish(asDealer),
    asNonDealer: finish(asNonDealer),
    fourths,
    bigDealInFourths: fourths.filter((loss) => loss.kind === "deal-in" && loss.loss >= MANGAN_LOSS).length,
    unread,
  };
}
