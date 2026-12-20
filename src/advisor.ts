/**
 * Best-discard advisor: for each discard from a closed 14-tile hand, an expected result that weighs
 * speed (how likely the hand reaches ready and wins), value (what it would score, with the real
 * yaku, dora, and winds from the scoring engine), your situation (in South 4, club points and
 * place, or a place goal), and the other players: an estimate of how likely each is ready and what
 * their hand is worth, from their riichi or calls. The discard with the best expected result wins.
 *
 * Hands ready or one away are scored exactly, by trying every tile that gets them there. Hands
 * further away use an estimate of their value (dora, value-tile pairs, all simples, one suit). The
 * chances are rules of thumb: the app can't see the other players' discards.
 */
import { countsOf, shantenOfCounts } from "./efficiency";
import { clubPoints, dealInRisk, FOLD_RISK, threatValue, type HandState, type Turn } from "./pushFold";
import type { Rules } from "./rules";
import { calculateScore } from "./scoring";
import { scoreTileHand, type WinContext } from "./tileHand";
import { codeOfKind, doraFromIndicator, isDragon, isTerminalOrHonor, kindOf, KIND_COUNT, windKind, WINDS, type TileCode, type Wind } from "./tiles";

export interface AdvisorSituation {
  seatWind: Wind;
  roundWind: Wind;
  doraIndicators: TileCode[];
  turn: Turn;
  /** The other three players, in turn order after you: on your right, across, on your left. */
  opponents: Opponent[];
  /** Everyone's scores: yours, then right, across, left (needed for South 4 and for a place goal). */
  scores: number[] | null;
  /** South 4: a win counts by the club points and place it brings. */
  allLast: boolean;
  /** Most points, or the place to reach (1st, 2nd or better, 3rd or better) after this hand. */
  goal: Goal;
}

/** What you can see of another player: nothing special yet, a riichi, or open calls. */
export type OpponentStatus = "none" | "riichi" | "calls";

export interface Opponent {
  status: OpponentStatus;
  /** With calls: what they show, each making the hand bigger. */
  shows: { dora: boolean; dragons: boolean; oneSuit: boolean };
  /** Your own guess of how expensive their hand is, or "auto" for the app's estimate. */
  guess: HandGuess;
}

export type HandGuess = "auto" | "cheap" | "mid" | "mangan" | "haneman" | "baiman";

/** What each guess is worth to a non-dealer (a dealer gets 1.5×). */
export const GUESS_VALUES: Record<Exclude<HandGuess, "auto">, number> = { cheap: 2000, mid: 5200, mangan: 8000, haneman: 12000, baiman: 16000 };

/** The advisor's guess about another player's hand. */
export interface OpponentEstimate {
  wind: Wind;
  isDealer: boolean;
  /** Chance they're ready (tenpai) now. */
  readyChance: number;
  /** What their hand is worth if they win, in points. */
  value: number;
  /** The value is your guess rather than the app's estimate. */
  guessed: boolean;
}

/** "points": the most points on average. A number: finish this place or better after this hand. */
export type Goal = "points" | 1 | 2 | 3;

/** In a place goal, results count as chance of reaching it × this, so they compare like points. */
export const GOAL_SCALE = 1000;

export interface DiscardPlan {
  discard: TileCode;
  shanten: number;
  /** Unseen tiles that bring the hand closer to ready. */
  tilesThatHelp: number;
  winChance: number;
  /** Average points when this hand wins (with riichi when closed). */
  averageWin: number;
  /** Yaku that most of the likely winning hands have, e.g. ["Riichi", "Tanyao"]. */
  likelyYaku: string[];
  /**
   * Expected result after the danger of pushing: points; club points × 1,000 in South 4; or, with a
   * place goal, the change in chance of reaching it × GOAL_SCALE.
   */
  expected: number;
  /** Points lost on average by dealing in while pushing this hand, to anyone. */
  danger: number;
  /** Chance of dealing in to each other player (right, across, left) while pushing this hand. */
  dealInBySeat: number[];
  /** When this discard leaves you ready: the tiles that win (ones you can still draw). */
  waits: TileCode[];
  /** How many of those winning tiles are left to draw. */
  waitsLeft: number;
}

export interface AdvisorResult {
  plans: DiscardPlan[];
  best: DiscardPlan;
  /** The fastest discard (fewest steps from ready, then most tiles that help). */
  fastest: DiscardPlan;
  /** With a riichi or calls at the table, whether folding is expected to do better than every discard. */
  fold: boolean;
  /** The estimate for each other player (right, across, left). */
  opponents: OpponentEstimate[];
  /** The expected result of folding (a small leftover risk). */
  foldExpected: number;
  /** With a place goal you haven't reached: no discard gives a real chance of reaching it this hand. */
  goalOutOfReach: boolean;
  /** With a place goal, the chance (0–1) of finishing this hand in that place or better after a plan. */
  goalChance: (plan: DiscardPlan) => number;
}

/** Your own draws left, roughly, at each stage of a hand. */
const TURNS_LEFT: Record<Turn, number> = { early: 14, middle: 9, late: 4 };
/** Each turn brings your draw plus discards you could ron; counted as this many chances per turn. */
const CHANCES_PER_TURN = 1.6;
/** Share of hands that end before you get to finish (someone else wins first). */
const HAND_KEEPS_GOING = 0.65;
/** How a win usually comes: by ron or tsumo. */
const RON_SHARE = 0.6;
/** Ura dora average about this many extra han for a riichi. */
const URA_HAN = 0.4;
/** Typical number of tiles that help a hand 1, 2, 3… steps from ready (fewer as it gets closer). */
const TYPICAL_HELPS = [0, 25, 45, 60, 72, 82, 90, 95];
/** Far from ready, each extra step back costs this share of the chance to get there (speed matters most). */
const STEP_BACK_PENALTY = 0.5;
/** Within this many points of the fastest discard, the difference is noise: take the fastest. */
const NOT_WORTH_SLOWING = 50;
/** With a place goal, chances within this (0.5%, in GOAL_SCALE units) of each other are a tie. */
const GOAL_NOISE = 5;
/** Chance another player is ready, by what you can see and the turn (calls: two or more, usually). */
const READY_CHANCE: Record<OpponentStatus, Record<Turn, number>> = {
  none: { early: 0.03, middle: 0.12, late: 0.3 },
  riichi: { early: 1, middle: 1, late: 1 },
  calls: { early: 0.3, middle: 0.5, late: 0.7 },
};
/** Han a quiet hand (no riichi, no calls) is worth on average, when it's ready. */
const QUIET_HAN = 2.5;
/** Each ready-looking player makes the hand end sooner, cutting your own chance to win by this share. */
const RACE_CUT = 0.1;

const percent = (count: number, total: number) => (total <= 0 ? 0 : count / total);

/** Chance to win from ready with `waits` unseen winning tiles, `turns` draws left, out of `unseen` tiles. */
function readyWinChance(waits: number, turns: number, unseen: number): number {
  if (waits <= 0 || turns <= 0) return 0;
  const miss = Math.pow(1 - percent(waits, unseen), CHANCES_PER_TURN * turns);
  return Math.min(0.95, (1 - miss) * HAND_KEEPS_GOING);
}

/** Expected han added by dora, red fives aside, for these tiles. */
function doraCount(counts: number[], doraKinds: number[]): number {
  return doraKinds.reduce((sum, kind) => sum + counts[kind], 0);
}

/** Points for `han` (may be fractional) at 30 fu, interpolated between whole han. */
function pointsFor(han: number, isDealer: boolean, rules: Rules): number {
  const at = (whole: number) =>
    whole <= 0 ? 0 : calculateScore({ han: whole, fu: 30, yakumanCount: 0 }, { isDealer, winType: "ron", honba: 0, riichiSticks: 0 }, rules).totalGained;
  const low = Math.floor(han);
  return at(low) + (at(low + 1) - at(low)) * (han - low);
}

/** Each other player (right, across, left): how likely they're ready and what their hand is worth, from what you can see. */
export function estimateOpponents(situation: Pick<AdvisorSituation, "seatWind" | "turn" | "opponents">, rules: Rules): OpponentEstimate[] {
  const mySeat = WINDS.indexOf(situation.seatWind);
  return situation.opponents.map((opponent, index) => {
    const wind = WINDS[(mySeat + index + 1) % 4];
    const theyDeal = wind === "east";
    let value: number;
    if (opponent.guess !== "auto") value = GUESS_VALUES[opponent.guess] * (theyDeal ? 1.5 : 1);
    else if (opponent.status === "riichi") value = threatValue("riichi", theyDeal);
    else if (opponent.status === "calls") {
      // A cheap call is about 1 han; dora shown adds about 2, a dragon pon 1, one suit (honitsu) 2.
      const { dora, dragons, oneSuit } = opponent.shows;
      value = pointsFor(1 + (dora ? 2 : 0) + (dragons ? 1 : 0) + (oneSuit ? 2 : 0), theyDeal, rules);
    } else value = pointsFor(QUIET_HAN, theyDeal, rules);
    return { wind, isDealer: theyDeal, readyChance: READY_CHANCE[opponent.status][situation.turn], value: Math.round(value / 100) * 100, guessed: opponent.guess !== "auto" };
  });
}

export function adviseDiscard(hand: TileCode[], situation: AdvisorSituation, rules: Rules): AdvisorResult {
  const isDealer = situation.seatWind === "east";
  const turns = TURNS_LEFT[situation.turn];
  const handCounts = countsOf(hand);
  const indicatorCounts = countsOf(situation.doraIndicators);
  // Copies you can still draw: not in your hand or the dora indicators.
  const live = handCounts.map((count, kind) => Math.max(0, 4 - count - indicatorCounts[kind]));
  const unseen = live.reduce((sum, count) => sum + count, 0);
  const doraKinds = situation.doraIndicators.map((indicator) => doraFromIndicator(kindOf(indicator)));
  const valueHonors = new Set([windKind(situation.seatWind), windKind(situation.roundWind)]);

  const context = (winType: "ron" | "tsumo"): WinContext => ({
    winType,
    seatWind: situation.seatWind,
    roundWind: situation.roundWind,
    riichi: "riichi",
    ippatsu: false,
    lastTile: false,
    rinshan: false,
    chankan: false,
    firstDraw: false,
    honba: 0,
    riichiSticks: 0,
  });

  const scores = situation.scores;
  const placeGoal = situation.goal !== "points" && scores !== null ? situation.goal : null;
  const useScores = scores !== null && (placeGoal !== null || situation.allLast);
  const placeOf = (all: number[]) => all.filter((score) => score > all[0]).length + 1;
  /** How good a set of scores is for you: reaching the goal, club points, or just points. */
  const measure = (all: number[]) =>
    placeGoal !== null ? (placeOf(all) <= placeGoal ? GOAL_SCALE : 0) : clubPoints(all)[0] * 1000;

  /** What gaining `points` by ron from seat `other` (1–3) is worth; negative points: paying them. */
  const worthRonWith = (other: number, points: number) => {
    if (!useScores) return points;
    const after = [...scores];
    after[0] += points;
    after[other] -= points;
    return measure(after) - measure(scores);
  };
  /** What gaining `points` by ron is worth, averaged over who pays. */
  const worthRon = (points: number) => {
    if (!useScores) return points;
    let total = 0;
    for (let other = 1; other < scores.length; other += 1) total += worthRonWith(other, points);
    return total / (scores.length - 1);
  };
  /** What gaining `points` by tsumo is worth: the other three each pay a share. */
  const worthTsumo = (points: number) => {
    if (!useScores) return points;
    const after = scores.map((score, seat) => (seat === 0 ? score + points : score - points / (scores.length - 1)));
    return measure(after) - measure(scores);
  };
  /** What a win worth `points` is worth here, by ron or tsumo in their usual shares. */
  const worth = (points: number) => RON_SHARE * worthRon(points) + (1 - RON_SHARE) * worthTsumo(points);

  const opponents = estimateOpponents(situation, rules);
  const showingThreat = situation.opponents.some((opponent) => opponent.status !== "none");
  const raceFactor = Math.max(
    0.4,
    1 - RACE_CUT * situation.opponents.reduce((sum, opponent, index) => sum + (opponent.status === "none" ? 0 : opponents[index].readyChance), 0),
  );

  // Ready hands, remembered by their tiles: many discards lead to the same ones.
  const readyCache = new Map<string, { value: number; worth: number; waits: number; kinds: number[]; yaku: string[] }>();
  /** A ready 13-tile hand: its unseen winning tiles, average points, and average worth per win. */
  function readyHand(counts: number[]): { value: number; worth: number; waits: number; kinds: number[]; yaku: string[] } {
    const key = counts.join("");
    const cached = readyCache.get(key);
    if (cached) return cached;
    const closedTiles = counts.flatMap((count, kind) => Array<TileCode>(count).fill(codeOfKind(kind)));
    let waits = 0;
    const kinds: number[] = [];
    let valueSum = 0;
    let worthSum = 0;
    const yakuCounts = new Map<string, number>();
    for (let kind = 0; kind < KIND_COUNT; kind += 1) {
      if (live[kind] <= 0) continue;
      counts[kind] += 1;
      const complete = shantenOfCounts(counts) < 0;
      counts[kind] -= 1;
      if (!complete) continue;
      const winningTile = codeOfKind(kind);
      const score = (winType: "ron" | "tsumo") => {
        const result = scoreTileHand({ closedTiles, winningTile, calls: [], doraIndicators: situation.doraIndicators, uraIndicators: [] }, context(winType), rules);
        return result.ok ? result : null;
      };
      const ron = score("ron");
      const tsumo = score("tsumo");
      if (!ron || !tsumo) continue;
      // Ura dora: worth a bit more on average, roughly the step from this han to the next.
      const ura = (result: typeof ron) => result.best.score.totalGained * (1 + URA_HAN * 0.5);
      const points = RON_SHARE * ura(ron) + (1 - RON_SHARE) * ura(tsumo);
      waits += live[kind];
      kinds.push(kind);
      valueSum += live[kind] * points;
      // Ron and tsumo move the scores differently, which matters for passing a player.
      worthSum += live[kind] * (RON_SHARE * worthRon(ura(ron)) + (1 - RON_SHARE) * worthTsumo(ura(tsumo)));
      for (const line of ron.best.han.lines) {
        const name = line.split(":")[0];
        if (!/dora/i.test(name)) yakuCounts.set(name, (yakuCounts.get(name) ?? 0) + live[kind]);
      }
    }
    const yaku = [...yakuCounts].filter(([, count]) => count >= waits / 2).map(([name]) => name);
    const result = { value: waits ? valueSum / waits : 0, worth: waits ? worthSum / waits : 0, waits, kinds, yaku };
    readyCache.set(key, result);
    return result;
  }

  /** A rough value for a hand still two or more away: riichi, dora, value pairs, all simples, one suit. */
  function estimatedValue(counts: number[]): number {
    let han = 1 + URA_HAN + doraCount(counts, doraKinds);
    for (let kind = 27; kind < KIND_COUNT; kind += 1) {
      if (!isDragon(kind) && !valueHonors.has(kind)) continue;
      if (counts[kind] >= 3) han += 1;
      else if (counts[kind] === 2) han += 0.5;
    }
    const outsiders = counts.reduce((sum, count, kind) => sum + (isTerminalOrHonor(kind) ? count : 0), 0);
    if (outsiders === 0) han += 0.9;
    else if (outsiders <= 2) han += 0.4;
    const suits = [0, 9, 18].map((start) => counts.slice(start, start + 9).reduce((sum, count) => sum + count, 0));
    const honors = counts.slice(27).reduce((sum, count) => sum + count, 0);
    const mostInOneSuit = Math.max(...suits);
    if (mostInOneSuit + honors >= 11) han += 1.5;
    if (mostInOneSuit >= 12) han += 2;
    return pointsFor(han, isDealer, rules);
  }

  /** The fewest steps from ready any discard leaves (to penalize going backwards when far away). */
  let fewestSteps = Infinity;

  /** Expected worth of a 13-tile hand, its win chance, and its average winning points. */
  function evaluate(counts: number[], turnsLeft: number, depth: number): { expected: number; winChance: number; value: number; yaku: string[]; helps: number } {
    const steps = shantenOfCounts(counts);
    if (steps === 0) {
      const ready = readyHand(counts);
      const winChance = readyWinChance(ready.waits, turnsLeft, unseen);
      return { expected: winChance * ready.worth, winChance, value: ready.value, yaku: ready.yaku, helps: ready.waits };
    }
    // Tiles that help: those that bring the hand a step closer.
    const helping: number[] = [];
    for (let kind = 0; kind < KIND_COUNT; kind += 1) {
      if (live[kind] <= 0) continue;
      counts[kind] += 1;
      if (shantenOfCounts(counts) < steps) helping.push(kind);
      counts[kind] -= 1;
    }
    const helps = helping.reduce((sum, kind) => sum + live[kind], 0);
    if (helps === 0) return { expected: 0, winChance: 0, value: 0, yaku: [], helps: 0 };
    const perDraw = percent(helps, unseen);

    if (steps >= 2 || depth === 0) {
      // Two or more away: fewer tiles help with each step closer. Each step takes about as long as a
      // typical hand at that distance, scaled by how much better or worse this hand is than typical.
      // Then a typical wait of about 5 tiles, and an estimated value.
      const typical = (step: number) => TYPICAL_HELPS[Math.min(step, TYPICAL_HELPS.length - 1)];
      const shape = Math.min(1.5, Math.max(0.5, helps / typical(steps)));
      let turnsToReady = 0;
      for (let step = 1; step <= steps; step += 1) turnsToReady += unseen / (typical(step) * shape);
      const stepsBack = Math.max(0, steps - fewestSteps);
      const reach = Math.pow(STEP_BACK_PENALTY, stepsBack) / (1 + Math.pow(turnsToReady / turnsLeft, 3));
      const winChance = reach * readyWinChance(5, Math.max(1, turnsLeft - turnsToReady), unseen);
      const value = estimatedValue(counts);
      return { expected: winChance * worth(value), winChance, value, yaku: [], helps };
    }

    // One away: try each helping tile with its best discard. The hand that results has only the
    // turns left after the helping tile arrives: on average, given that it arrives in time, after
    // 1/q − T(1−q)^T / (1 − (1−q)^T) draws (q = chance per draw, T = turns left).
    const missAll = Math.pow(1 - perDraw, turnsLeft);
    const arrival = missAll >= 1 ? turnsLeft : 1 / perDraw - (turnsLeft * missAll) / (1 - missAll);
    const branchTurns = Math.max(1, turnsLeft - arrival);
    let weighted = 0;
    let weightedChance = 0;
    let weightedValue = 0;
    let counted = 0;
    const yakuCounts = new Map<string, number>();
    for (const kind of helping) {
      counts[kind] += 1;
      let best: ReturnType<typeof evaluate> | null = null;
      for (let next = 0; next < KIND_COUNT; next += 1) {
        if (counts[next] === 0) continue;
        counts[next] -= 1;
        if (shantenOfCounts(counts) < steps) {
          const option = evaluate(counts, branchTurns, depth - 1);
          if (!best || option.expected > best.expected) best = option;
        }
        counts[next] += 1;
      }
      counts[kind] -= 1;
      if (!best) continue;
      counted += live[kind];
      weighted += live[kind] * best.expected;
      weightedChance += live[kind] * best.winChance;
      weightedValue += live[kind] * best.value;
      for (const name of best.yaku) yakuCounts.set(name, (yakuCounts.get(name) ?? 0) + live[kind]);
    }
    if (counted === 0) return { expected: 0, winChance: 0, value: 0, yaku: [], helps };
    // Chance of drawing a helping tile in time, then the average result of the hands it leads to.
    const reach = 1 - Math.pow(1 - perDraw, turnsLeft);
    const yaku = [...yakuCounts].filter(([, count]) => count >= counted / 2).map(([name]) => name);
    return { expected: reach * (weighted / counted), winChance: reach * (weightedChance / counted), value: weightedValue / counted, yaku, helps };
  }

  const plans: DiscardPlan[] = [];
  const counts = [...handCounts];
  for (let kind = 0; kind < KIND_COUNT; kind += 1) {
    if (counts[kind] === 0) continue;
    counts[kind] -= 1;
    fewestSteps = Math.min(fewestSteps, shantenOfCounts(counts));
    counts[kind] += 1;
  }
  for (let kind = 0; kind < KIND_COUNT; kind += 1) {
    if (counts[kind] === 0) continue;
    counts[kind] -= 1;
    const steps = shantenOfCounts(counts);
    const result = evaluate(counts, turns, 1);
    const handState: HandState = steps <= 0 ? "ready" : steps === 1 ? "one" : "far";
    // Dealing in to each player: the chance they're ready × the chance one of your pushed tiles hits.
    // Against a riichi more tiles are dangerous than against calls (whose waits are often narrower).
    const dealInBySeat = situation.opponents.map(
      (opponent, index) => opponents[index].readyChance * dealInRisk(handState, situation.turn, opponent.status === "riichi" ? "riichi" : "open", 1),
    );
    const danger = dealInBySeat.reduce((sum, chance, index) => sum + chance * opponents[index].value, 0);
    // What dealing in costs you: paid to that player, so it can change places.
    const dangerWorth = dealInBySeat.reduce((sum, chance, index) => sum + chance * worthRonWith(index + 1, -opponents[index].value), 0);
    const ready = steps === 0 ? readyHand(counts) : null;
    plans.push({
      waits: ready ? ready.kinds.map(codeOfKind) : [],
      waitsLeft: ready ? ready.waits : 0,
      discard: codeOfKind(kind),
      shanten: steps,
      tilesThatHelp: result.helps,
      winChance: result.winChance * raceFactor,
      averageWin: result.value,
      likelyYaku: result.yaku,
      expected: result.expected * raceFactor + dangerWorth,
      danger,
      dealInBySeat,
    });
    counts[kind] += 1;
  }
  /** Plain points on average, the tiebreak when a place goal can't tell discards apart. */
  const pointsOf = (plan: DiscardPlan) => plan.winChance * plan.averageWin - plan.danger;
  const noise = placeGoal !== null ? GOAL_NOISE : NOT_WORTH_SLOWING;
  plans.sort(
    (first, second) =>
      (Math.abs(second.expected - first.expected) >= 0.5 ? second.expected - first.expected : 0) ||
      (placeGoal !== null ? pointsOf(second) - pointsOf(first) : 0) ||
      first.shanten - second.shanten ||
      second.tilesThatHelp - first.tilesThatHelp,
  );
  const fastest = [...plans].sort((first, second) => first.shanten - second.shanten || second.tilesThatHelp - first.tilesThatHelp)[0];
  let best = plans[0].expected - fastest.expected < noise ? fastest : plans[0];
  if (placeGoal !== null && best === fastest) {
    // The goal makes no real difference between these: choose among them by points, as in "Most points".
    const tied = plans.filter((plan) => plan.expected >= plans[0].expected - noise);
    const mostPoints = tied.reduce((top, plan) => (pointsOf(plan) > pointsOf(top) ? plan : top));
    if (pointsOf(mostPoints) - pointsOf(fastest) >= NOT_WORTH_SLOWING) best = mostPoints;
  }
  // Folding isn't perfectly safe: a little risk remains against each player who may be ready.
  const foldExpected = opponents.reduce((sum, opponent, index) => sum + FOLD_RISK * opponent.readyChance * worthRonWith(index + 1, -opponent.value), 0);
  const goalNow = placeGoal !== null && scores !== null && placeOf(scores) <= placeGoal ? 1 : 0;
  const goalChance = (plan: DiscardPlan) => Math.min(1, Math.max(0, goalNow + plan.expected / GOAL_SCALE));
  const goalOutOfReach = placeGoal !== null && goalNow === 0 && plans[0].expected < GOAL_NOISE;
  return { plans, best, fastest, fold: showingThreat && best.expected < foldExpected, foldExpected, goalOutOfReach, goalChance, opponents };
}
