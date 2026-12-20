/**
 * A riichi game tracked hand by hand. The game is stored as the list of things that happened
 * (riichi, wins, draws, chonbo); the current round, dealer, honba, sticks, and scores are worked
 * out by replaying them, so undo is just removing the last event.
 */
import { placements, rankedPoints } from "../club/clubData";
import { newGameId, type GameSource, type HandOutcome, type LoggedGame } from "../journal/journalData";
import type { Rules } from "../rules";
import { t } from "../i18n";
import { calculateScore, limitLabel } from "../scoring";

/** Seat 0 started as East (the first dealer), then South, West, North. */
export type SeatIndex = 0 | 1 | 2 | 3;

export interface LivePlayer {
  name: string;
  /** Club site id when picked from the club list. */
  clubId: string | null;
}

export type LiveEvent =
  | { type: "riichi"; player: SeatIndex }
  | {
      type: "win";
      winner: SeatIndex;
      /** The player who dealt in, or null for tsumo. */
      from: SeatIndex | null;
      han: number;
      fu: number;
      yakumanCount: number;
      /** Yaku ids, if they were entered. */
      yaku?: string[];
      /** Payments typed in by hand instead of han and fu (before honba and riichi sticks). */
      points?: TypedPoints;
    }
  | { type: "draw"; tenpai: SeatIndex[] }
  | { type: "chonbo"; player: SeatIndex };

/**
 * A hand's payments typed in directly: `ron` from the discarder; for tsumo, `all` from everyone
 * when the dealer wins, or `dealer` and `nonDealer` when a non-dealer wins.
 */
export interface TypedPoints {
  ron?: number;
  all?: number;
  dealer?: number;
  nonDealer?: number;
}

/** Problems with typed payments for this kind of win; empty if they're fine. */
export function typedPointsProblems(points: TypedPoints, winType: "ron" | "tsumo", winnerIsDealer: boolean): string[] {
  const needed: [keyof TypedPoints, string][] =
    winType === "ron"
      ? [["ron", t("the ron payment")]]
      : winnerIsDealer
        ? [["all", t("what each player pays")]]
        : [["dealer", t("what the dealer pays")], ["nonDealer", t("what each non-dealer pays")]];
  const problems: string[] = [];
  for (const [field, label] of needed) {
    const value = points[field];
    if (value === undefined || !Number.isFinite(value) || value <= 0 || value % 100 !== 0 || value > 200000) {
      problems.push(t("Enter {label} in hundreds (for example 3900).", { label }));
    }
  }
  return problems;
}

export interface LiveGame {
  id: string;
  /** "YYYY-MM-DD" */
  date: string;
  source: GameSource;
  players: [LivePlayer, LivePlayer, LivePlayer, LivePlayer];
  /** Which seat is the app's user, or null if not playing. */
  me: SeatIndex | null;
  events: LiveEvent[];
}

export const STARTING_SCORE = 25000;
const NOTEN_PAYMENT = 3000;
const CHONBO_PAYMENT = 3000;
const ROUND_NAMES = [t("East"), t("South")];
export const WIND_NAMES = [t("East"), t("South"), t("West"), t("North")];

/** What happened in one hand, for the hand history. */
export interface HandRecord {
  /** e.g. "East 1", "South 4" */
  round: string;
  honba: number;
  dealer: SeatIndex;
  riichi: SeatIndex[];
  result: LiveEvent;
  /** Points each seat gained or lost in this hand (riichi deposits included). */
  changes: [number, number, number, number];
  /** Short text such as "West ron from East: 3 han 30 fu, 3,900". */
  summary: string;
  /** Where this hand's events sit in the game's event list: its riichi declarations, then `result`. */
  firstEvent: number;
  lastEvent: number;
  /** Set when typed points no longer fit the hand, e.g. an earlier edit changed who the dealer is. */
  problem?: string;
}

export interface LiveState {
  /** 0 = East round, 1 = South round. */
  round: number;
  /** 1–4 within the round. */
  handNumber: number;
  dealer: SeatIndex;
  honba: number;
  riichiSticks: number;
  scores: [number, number, number, number];
  /** Seats that have declared riichi in the current hand. */
  riichiThisHand: SeatIndex[];
  hands: HandRecord[];
  finished: boolean;
}

export function roundName(state: { round: number; handNumber: number }): string {
  return t("{wind} {number}", { wind: ROUND_NAMES[state.round], number: state.handNumber });
}

/** A seat's wind in the current hand: the dealer is East, then counter-clockwise. */
export function seatWind(seat: SeatIndex, dealer: SeatIndex): number {
  return (seat - dealer + 4) % 4;
}

function formatPoints(points: number): string {
  return points.toLocaleString("en-US");
}

/** "3 han 30 fu", "4 han 30 fu (Mangan)", "Haneman (6 han)", "2x Yakuman"... */
export function handName(han: number, fu: number, yakumanCount: number, rules: Rules): string {
  const { limitName } = calculateScore({ han, fu, yakumanCount }, { isDealer: false, winType: "ron", honba: 0, riichiSticks: 0 }, rules);
  if (yakumanCount > 0) return limitLabel(limitName) ?? t("Yakuman");
  if (han >= 5) return `${limitLabel(limitName)} (${t("{count} han", { count: han })})`;
  const value = t("{han} han {fu} fu", { han, fu });
  return limitName ? `${value} (${limitLabel(limitName)})` : value;
}

/** "3,900", "2,000 all", "1,000 / 2,000" (non-dealers / dealer). */
function typedDescription(points: TypedPoints): string {
  if (points.ron !== undefined) return formatPoints(points.ron);
  if (points.all !== undefined) return t("{points} all", { points: formatPoints(points.all) });
  return `${formatPoints(points.nonDealer ?? 0)} / ${formatPoints(points.dealer ?? 0)}`;
}

/**
 * What each seat pays the winner, including honba (riichi sticks are added separately), from either
 * han and fu or typed points.
 */
export function winPayments(
  event: Extract<LiveEvent, { type: "win" }>,
  winnerIsDealer: boolean,
  dealer: SeatIndex,
  honba: number,
  rules: Rules,
): [number, number, number, number] {
  const payments: [number, number, number, number] = [0, 0, 0, 0];
  const honbaRon = honba * rules.honbaPoints;
  const honbaEach = honbaRon / 3;
  if (event.points) {
    if (event.from !== null) {
      payments[event.from] = (event.points.ron ?? 0) + honbaRon;
      return payments;
    }
    for (let seat = 0; seat < 4; seat++) {
      if (seat === event.winner) continue;
      const base = winnerIsDealer ? (event.points.all ?? 0) : seat === dealer ? (event.points.dealer ?? 0) : (event.points.nonDealer ?? 0);
      payments[seat] = base + honbaEach;
    }
    return payments;
  }
  const result = calculateScore(
    { han: event.han, fu: event.fu, yakumanCount: event.yakumanCount },
    { isDealer: winnerIsDealer, winType: event.from === null ? "tsumo" : "ron", honba, riichiSticks: 0 },
    rules,
  );
  if (event.from !== null) {
    payments[event.from] = result.payments[0].amount;
  } else {
    for (let seat = 0; seat < 4; seat++) {
      if (seat === event.winner) continue;
      payments[seat] = winnerIsDealer || seat === dealer ? result.payments[0].amount : result.payments[1].amount;
    }
  }
  return payments;
}

/** Replays the events to get where the game stands. */
export function liveState(game: LiveGame, rules: Rules): LiveState {
  const scores: [number, number, number, number] = [STARTING_SCORE, STARTING_SCORE, STARTING_SCORE, STARTING_SCORE];
  let round = 0;
  let handNumber = 1;
  let dealer: SeatIndex = 0;
  let honba = 0;
  let riichiSticks = 0;
  let riichiThisHand: SeatIndex[] = [];
  let finished = false;
  const hands: HandRecord[] = [];
  /** Scores when the current hand began, to show what each hand changed. */
  let handStartScores = [...scores];
  /** Index of the first event of the current hand. */
  let handStartEvent = 0;
  const names = game.players.map((player) => player.name);

  /** Moves the dealer seat on; after South 4 the game is over. */
  const advanceDealer = () => {
    dealer = ((dealer + 1) % 4) as SeatIndex;
    handNumber += 1;
    if (handNumber > 4) {
      handNumber = 1;
      round += 1;
      // The club plays East and South only (no West round).
      if (round >= ROUND_NAMES.length) {
        finished = true;
        round = ROUND_NAMES.length - 1;
        handNumber = 4;
      }
    }
  };

  const finishHand = (result: LiveEvent, summary: string, eventIndex: number, problem?: string) => {
    hands.push({
      round: roundName({ round, handNumber }),
      honba,
      dealer,
      riichi: riichiThisHand,
      result,
      changes: scores.map((score, seat) => score - handStartScores[seat]) as HandRecord["changes"],
      summary,
      firstEvent: handStartEvent,
      lastEvent: eventIndex,
      ...(problem ? { problem } : {}),
    });
    riichiThisHand = [];
    handStartScores = [...scores];
    handStartEvent = eventIndex + 1;
  };

  for (const [eventIndex, event] of game.events.entries()) {
    if (finished) break;

    if (event.type === "riichi") {
      scores[event.player] -= rules.riichiStickPoints;
      riichiSticks += 1;
      riichiThisHand = [...riichiThisHand, event.player];
      continue;
    }

    if (event.type === "win") {
      const isDealer = event.winner === dealer;
      const payments = winPayments(event, isDealer, dealer, honba, rules);
      let gained = riichiSticks * rules.riichiStickPoints;
      for (let seat = 0; seat < 4; seat++) {
        scores[seat] -= payments[seat];
        gained += payments[seat];
      }
      scores[event.winner] += gained;
      riichiSticks = 0;
      const value = event.points ? t("{points} (typed)", { points: typedDescription(event.points) }) : handName(event.han, event.fu, event.yakumanCount, rules);
      const typedProblem =
        event.points && typedPointsProblems(event.points, event.from === null ? "tsumo" : "ron", isDealer).length > 0
          ? t("The typed points don't fit: {name} is the dealer in this hand now. Edit it to fix the points.", { name: names[dealer] })
          : undefined;
      const summary =
        event.from === null
          ? t("{winner} tsumo: {value}, +{points}", { winner: names[event.winner], value, points: formatPoints(gained) })
          : t("{winner} ron from {loser}: {value}, +{points}", { winner: names[event.winner], loser: names[event.from], value, points: formatPoints(gained) });
      finishHand(event, summary, eventIndex, typedProblem);
      // A dealer win repeats the hand (also in South 4, where the club plays on while the dealer wins).
      if (isDealer) {
        honba += 1;
      } else {
        honba = 0;
        advanceDealer();
      }
      continue;
    }

    if (event.type === "draw") {
      const tenpai = event.tenpai;
      if (tenpai.length > 0 && tenpai.length < 4) {
        for (let seat = 0; seat < 4; seat++) {
          scores[seat] += tenpai.includes(seat as SeatIndex) ? NOTEN_PAYMENT / tenpai.length : -NOTEN_PAYMENT / (4 - tenpai.length);
        }
      }
      const who =
        tenpai.length === 0 ? t("nobody tenpai") : tenpai.length === 4 ? t("everyone tenpai") : t("tenpai: {names}", { names: tenpai.map((seat) => names[seat]).join(t(", ")) });
      finishHand(event, t("Draw ({who})", { who }), eventIndex);
      honba += 1;
      if (!tenpai.includes(dealer)) advanceDealer();
      continue;
    }

    // Chonbo: 3,000 to each other player; the hand is replayed, and its riichi deposits go back.
    for (let seat = 0; seat < 4; seat++) {
      if (seat === event.player) scores[seat] -= CHONBO_PAYMENT * 3;
      else scores[seat] += CHONBO_PAYMENT;
    }
    for (const seat of riichiThisHand) scores[seat] += rules.riichiStickPoints;
    riichiSticks -= riichiThisHand.length;
    finishHand(event, t("Chonbo by {name}: pays {points} to each player; hand replayed", { name: names[event.player], points: formatPoints(CHONBO_PAYMENT) }), eventIndex);
  }

  return { round, handNumber, dealer, honba, riichiSticks, scores, riichiThisHand, hands, finished };
}

/**
 * The game with one recorded hand replaced: its riichi declarations and its result. Later hands
 * stay as they were and are replayed, so their scores, dealer, and honba follow the change.
 */
export function replaceHand(game: LiveGame, hand: HandRecord, riichi: SeatIndex[], result: LiveEvent): LiveGame {
  const handEvents: LiveEvent[] = [...[...riichi].sort().map((player): LiveEvent => ({ type: "riichi", player })), result];
  return { ...game, events: [...game.events.slice(0, hand.firstEvent), ...handEvents, ...game.events.slice(hand.lastEvent + 1)] };
}

/** The game with one recorded hand (and its riichi declarations) removed. */
export function deleteHand(game: LiveGame, hand: HandRecord): LiveGame {
  return { ...game, events: [...game.events.slice(0, hand.firstEvent), ...game.events.slice(hand.lastEvent + 1)] };
}

export interface FinalResult {
  /** Seats in finishing order. */
  order: SeatIndex[];
  /** Final score per seat, with leftover riichi sticks given to 1st. */
  scores: [number, number, number, number];
  /** 1–4 per seat (ties share the better place). */
  places: [number, number, number, number];
  /** Club points per seat. */
  points: [number, number, number, number];
}

/**
 * Final standings. Leftover riichi sticks go to 1st place (club rule). Ties are broken by
 * seat order from the first dealer for listing; tied players share the place and its points.
 */
export function finalResult(state: LiveState, rules: Rules): FinalResult {
  const scores = [...state.scores] as FinalResult["scores"];
  const order = ([0, 1, 2, 3] as SeatIndex[]).sort((first, second) => scores[second] - scores[first] || first - second);
  scores[order[0]] += state.riichiSticks * rules.riichiStickPoints;
  const ordered = order.map((seat) => scores[seat]);
  const orderedPlaces = placements(ordered);
  const orderedPoints = rankedPoints(ordered);
  const places = [0, 0, 0, 0] as FinalResult["places"];
  const points = [0, 0, 0, 0] as FinalResult["points"];
  order.forEach((seat, index) => {
    places[seat] = orderedPlaces[index];
    points[seat] = orderedPoints[index];
  });
  return { order, scores, places, points };
}

/**
 * The finished game as an entry for "My games", from the user's seat: place, score, and their
 * riichi, wins, and deal-ins worked out from the recorded hands.
 */
function savedOutcome(result: LiveEvent): HandOutcome {
  if (result.type === "win") return { kind: "win", winner: result.winner, from: result.from };
  if (result.type === "chonbo") return { kind: "chonbo", player: result.player };
  return { kind: "draw" };
}

export function toLoggedGame(game: LiveGame, state: LiveState, rules: Rules): LoggedGame | null {
  if (game.me === null) return null;
  const me = game.me;
  const result = finalResult(state, rules);
  const played = state.hands.filter((hand) => hand.result.type !== "chonbo");
  const riichi = { won: 0, dealtIn: 0, draw: 0, otherWon: 0 };
  let ronWins = 0;
  let tsumoWins = 0;
  let dealIns = 0;
  for (const hand of played) {
    const outcome = hand.result;
    const iWon = outcome.type === "win" && outcome.winner === me;
    const iDealtIn = outcome.type === "win" && outcome.from === me;
    if (iWon) {
      if (outcome.from === null) tsumoWins += 1;
      else ronWins += 1;
    }
    if (iDealtIn) dealIns += 1;
    if (hand.riichi.includes(me)) {
      if (iWon) riichi.won += 1;
      else if (iDealtIn) riichi.dealtIn += 1;
      else if (outcome.type === "draw") riichi.draw += 1;
      else riichi.otherWon += 1;
    }
  }
  const others = game.players.filter((_, seat) => seat !== me).map((player) => player.name);
  return {
    id: newGameId(),
    date: game.date,
    source: game.source,
    seat: (["east", "south", "west", "north"] as const)[me],
    place: result.places[me] as LoggedGame["place"],
    score: result.scores[me],
    riichi,
    ronWins,
    tsumoWins,
    dealIns,
    handsWithCalls: 0,
    // A game ended before any hand was played has no hand count (0 isn't a valid count).
    hands: played.length > 0 ? played.length : null,
    notes: t("Tracked live with {names}.", { names: others.join(t(", ")) }),
    clubGame: null,
    live: {
      players: game.players.map((player) => player.name),
      scores: [...result.scores],
      points: [...result.points],
      hands: state.hands.map((hand) => ({
        round: hand.round,
        honba: hand.honba,
        summary: hand.summary,
        changes: [...hand.changes],
        dealer: hand.dealer,
        riichi: [...hand.riichi],
        outcome: savedOutcome(hand.result),
      })),
    },
  };
}

/**
 * Each seat's score at the start and after every hand, for the progression chart. If riichi has
 * been declared in the hand in progress, the current scores are added as a last point.
 */
export interface ProgressionPoint {
  /** "Start", or the hand, e.g. "East 2" or "East 2-1" with honba. */
  label: string;
  scores: number[];
}

/** Everyone's score at the start and after each hand, from each hand's score changes. */
export function progressionPoints(hands: { round: string; honba: number; changes: number[] }[]): ProgressionPoint[] {
  const points: ProgressionPoint[] = [{ label: t("Start"), scores: [STARTING_SCORE, STARTING_SCORE, STARTING_SCORE, STARTING_SCORE] }];
  for (const hand of hands) {
    const previous = points[points.length - 1].scores;
    points.push({ label: hand.round + (hand.honba > 0 ? `-${hand.honba}` : ""), scores: previous.map((score, seat) => score + hand.changes[seat]) });
  }
  return points;
}

export function scoreProgression(state: LiveState): ProgressionPoint[] {
  const points = progressionPoints(state.hands);
  if (state.riichiThisHand.length > 0) points.push({ label: t("Now"), scores: [...state.scores] });
  return points;
}
