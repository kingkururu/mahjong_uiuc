/**
 * Fu quiz: practice counting fu. Shows a random winning hand, asks for its fu, then explains
 * where each fu comes from. Hands are generated at random and scored by the same engine as
 * "From tiles", so the answer and its explanation always match the calculator.
 */
import { t } from "./i18n";
import type { Rules } from "./rules";
import { scoreTileHand, tilesForCall, type Call, type CallType, type FuPart, type TileHand, type WinContext } from "./tileHand";
import { codeOfKind, KIND_COUNT, parseTiles, sortTiles, WINDS, type TileCode, type Wind } from "./tiles";
import { create, renderTile } from "./ui";

export const FU_CHOICES = [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110];

export interface FuQuestion {
  hand: TileHand;
  context: WinContext;
  fu: number;
  fuLines: string[];
  /** The fu as pieces with their tiles, for drawing the answer. */
  fuParts: FuPart[];
  wait: string;
}

/** A repeatable random number generator (mulberry32), so tests can replay the same hands. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

type GroupShape = "sequence" | "triplet" | "quad";
interface PlannedGroup {
  shape: GroupShape;
  tiles: TileCode[];
}

const pick = <T>(items: T[], random: () => number): T => items[Math.floor(random() * items.length)];

/** Tries to plan one random hand; null when the random choices ran out of tiles. */
function tryQuestion(rules: Rules, random: () => number): FuQuestion | null {
  const counts = new Array<number>(KIND_COUNT).fill(0);
  const take = (kind: number, count: number) => {
    if (counts[kind] + count > 4) return false;
    counts[kind] += count;
    return true;
  };
  const randomKind = () => (random() < 0.3 ? 27 + Math.floor(random() * 7) : Math.floor(random() * 27));

  const winType = random() < 0.4 ? "tsumo" : "ron";
  const context: WinContext = {
    winType,
    seatWind: pick<Wind>(WINDS, random),
    roundWind: random() < 0.6 ? "east" : "south",
    riichi: "none",
    ippatsu: false,
    lastTile: false,
    rinshan: false,
    chankan: false,
    firstDraw: false,
    honba: 0,
    riichiSticks: 0,
  };

  let closedTiles: TileCode[];
  let winningTile: TileCode;
  const calls: Call[] = [];

  if (random() < 0.05) {
    // Seven pairs (always 25 fu), kept rare so the quiz is mostly about counting.
    const kinds = new Set<number>();
    while (kinds.size < 7) kinds.add(randomKind());
    const tiles = [...kinds].flatMap((kind) => [codeOfKind(kind), codeOfKind(kind)]);
    winningTile = tiles.splice(Math.floor(random() * tiles.length), 1)[0];
    closedTiles = tiles;
  } else {
    const groups: PlannedGroup[] = [];
    while (groups.length < 4) {
      const roll = random();
      if (roll < 0.55) {
        const suit = Math.floor(random() * 3);
        const start = suit * 9 + Math.floor(random() * 7);
        if (![0, 1, 2].every((step) => counts[start + step] < 4)) return null;
        [0, 1, 2].forEach((step) => take(start + step, 1));
        groups.push({ shape: "sequence", tiles: [0, 1, 2].map((step) => codeOfKind(start + step)) });
      } else {
        const shape: GroupShape = roll < 0.93 ? "triplet" : "quad";
        const kind = randomKind();
        if (!take(kind, shape === "quad" ? 4 : 3)) return null;
        groups.push({ shape, tiles: new Array<TileCode>(shape === "quad" ? 4 : 3).fill(codeOfKind(kind)) });
      }
    }
    const pairKind = randomKind();
    if (!take(pairKind, 2)) return null;

    const isOpen = random() < 0.35;
    const toCall = isOpen ? 1 + Math.floor(random() * 2) : 0;
    const closedGroups: TileCode[][] = [];
    groups.forEach((group, index) => {
      // Quads are always declared; the first `toCall` groups are called from other players.
      const called = index < toCall;
      if (group.shape === "quad" || called) {
        const type: CallType = group.shape === "sequence" ? "chi" : group.shape === "triplet" ? "pon" : called ? "open_kan" : "closed_kan";
        calls.push({ type, tiles: tilesForCall(type, group.tiles[0]) as TileCode[] });
      } else {
        closedGroups.push(group.tiles);
      }
    });
    closedGroups.push([codeOfKind(pairKind), codeOfKind(pairKind)]);
    const winningGroup = pick(closedGroups, random);
    winningTile = pick(winningGroup, random);
    closedTiles = closedGroups.flat();
    closedTiles.splice(closedTiles.indexOf(winningTile), 1);
  }

  const isOpen = calls.some((call) => call.type !== "closed_kan");
  if (!isOpen && random() < 0.6) context.riichi = "riichi";
  const hand: TileHand = { closedTiles: sortTiles(closedTiles), winningTile, calls, doraIndicators: [], uraIndicators: [] };
  const result = scoreTileHand(hand, context, rules);
  if (!result.ok || result.best.han.yakumanCount > 0 || !FU_CHOICES.includes(result.best.fu)) return null;
  return { hand, context, fu: result.best.fu, fuLines: result.best.fuLines, fuParts: result.best.fuParts, wait: result.best.wait };
}

/** A random winning hand with at least one yaku (not a yakuman), and its fu. */
export function randomFuQuestion(rules: Rules, random: () => number = Math.random): FuQuestion {
  for (;;) {
    const question = tryQuestion(rules, random);
    if (question) return question;
  }
}

const WIND_LABELS: Record<Wind, string> = { east: t("East"), south: t("South"), west: t("West"), north: t("North") };

function situation(question: FuQuestion): string {
  const { context, hand } = question;
  const isOpen = hand.calls.some((call) => call.type !== "closed_kan");
  return [
    context.winType === "tsumo" ? t("Tsumo") : t("Ron"),
    isOpen ? t("Open hand") : t("Closed hand"),
    t("Seat wind: {wind}", { wind: WIND_LABELS[context.seatWind] }),
    t("Round wind: {wind}", { wind: WIND_LABELS[context.roundWind] }),
    ...(context.riichi === "riichi" ? [t("Riichi")] : []),
  ].join(" · ");
}

function handView(question: FuQuestion): HTMLElement {
  const view = create("div", "fuquiz-hand");
  // The closed tiles and the winning tile share one row sized to the hand, so it fills the width.
  const closed = create("div", "fuquiz-closed");
  closed.style.setProperty("--tiles", String(question.hand.closedTiles.length + 1));
  closed.append(...question.hand.closedTiles.map((tile) => renderTile(tile)), renderTile(question.hand.winningTile!, undefined, "fuquiz-win-tile"));
  view.append(closed, create("span", "fuquiz-label", t("Gold outline: the winning tile")));
  if (question.hand.calls.length > 0) {
    const calls = create("div", "fuquiz-calls");
    calls.append(create("span", "fuquiz-label", t("Calls")));
    for (const call of question.hand.calls) {
      const group = create("span", `fuquiz-call fuquiz-call-${call.type}`);
      group.append(...call.tiles.map((tile) => renderTile(tile)));
      if (call.type === "closed_kan") group.append(create("span", "fuquiz-call-note", t("closed kan")));
      calls.append(group);
    }
    view.append(calls);
  }
  return view;
}

/**
 * How to count fu, as pictures with few words: the steps as cards, the triplet and kan values as a
 * grid with example tiles, and the special cases as one-line chips. The values match the scoring
 * engine (tileHand.ts calculateFu), so the guide always agrees with the quiz's answers.
 */
function fuGuide(): HTMLElement {
  const guide = create("details", "card fuquiz-guide");
  const tileStrip = (tiles: string) => {
    const strip = create("span", "fu-guide-tiles");
    strip.append(...parseTiles(tiles).map((tile) => renderTile(tile)));
    return strip;
  };

  // The steps: a big number, a few words, and example tiles where they help.
  const steps = create("ol", "fu-steps");
  const step = (value: string, label: string, kind: string, tiles = "") => {
    const card = create("li", `fu-step fu-part-${kind}`);
    card.append(create("strong", "fu-step-value", value), create("span", "fu-step-label", label));
    if (tiles) card.append(tileStrip(tiles));
    steps.append(card);
  };
  step("20", t("Start"), "base");
  step("+10", t("Closed ron"), "win");
  step("+2", t("Tsumo (not pinfu)"), "win");
  step("+2…32", t("Each triplet or kan"), "set", "555m");
  step("+2", t("Value pair"), "pair", "7z7z");
  step("+2", t("One-tile wait"), "wait", "4m6m");
  step("↑10", t("Round up: 32 → 40"), "rounding");

  // Triplets and kans: double for 1, 9, or honors; double when closed; ×4 for a kan.
  const grid = create("div", "fu-grid");
  grid.append(create("span", ""), tileStrip("5m5m5m"), tileStrip("9m9m9m"));
  for (const [label, simple, outside] of [
    [t("Open triplet"), 2, 4],
    [t("Closed triplet"), 4, 8],
    [t("Open kan"), 8, 16],
    [t("Closed kan"), 16, 32],
  ] as [string, number, number][]) {
    grid.append(create("span", "fu-grid-label", label), create("span", `fu-grid-value fu-size-${simple}`, String(simple)), create("span", `fu-grid-value fu-size-${outside}`, String(outside)));
  }

  const special = create("ul", "fu-special");
  special.append(
    ...[
      t("Seven pairs: always 25"),
      t("Pinfu: 20 by tsumo, 30 by ron"),
      t("Open hand: at least 30"),
      t("Triplet finished by ron counts as open"),
      t("Several readings: the highest counts"),
    ].map((text) => create("li", "", text)),
  );

  guide.append(
    create("summary", "", t("How to count fu")),
    steps,
    create("h3", "", t("Triplets and kans")),
    create("p", "fu-guide-note", t("1, 9, and honors double it; closed doubles it; a kan is ×4.")),
    grid,
    create("h3", "", t("Special cases")),
    special,
  );
  return guide;
}

/**
 * The answer as a picture: a bar split into the fu each piece adds (the rounding hatched), then
 * each piece with its tiles, so sequences at 0 fu and the triplets that matter are easy to see.
 */
function fuBreakdown(question: FuQuestion): HTMLElement {
  const box = create("div", "fu-breakdown");
  const bar = create("div", "fu-bar");
  bar.setAttribute("role", "img");
  bar.setAttribute("aria-label", question.fuLines.join(" "));
  for (const part of question.fuParts) {
    if (part.points <= 0) continue;
    const segment = create("span", `fu-segment fu-${part.kind}`, `+${part.points}`);
    segment.style.flexGrow = String(part.points);
    segment.title = part.label;
    bar.append(segment);
  }
  const list = create("ol", "fu-parts");
  for (const part of question.fuParts) {
    const item = create("li", `fu-part fu-part-${part.kind}${part.points === 0 ? " fu-part-zero" : ""}`);
    const tiles = create("span", "fu-part-tiles");
    if (part.tiles.length > 0) tiles.append(...part.tiles.map((tile) => renderTile(tile)));
    else tiles.append(create("span", `fu-part-key fu-${part.kind}`));
    item.append(tiles, create("span", "fu-part-label", part.label.replace(/: \+\d+$/, "")), create("span", "fu-part-points", part.kind === "fixed" ? `${part.points}` : `+${part.points}`));
    list.append(item);
  }
  box.append(bar, list, create("p", "fu-total", t("= {fu} fu", { fu: question.fu })));
  return box;
}

/** The quiz screen: a hand, a button per fu value, then the answer and its explanation. */
export function initFuQuiz(container: HTMLElement, rules: Rules, random: () => number = Math.random): void {
  let streak = 0;
  let answered = 0;
  let right = 0;
  // The guide stays put (open or closed) while the hands below it change.
  const guide = fuGuide();
  const quiz = create("div", "fuquiz-area");
  container.replaceChildren(
    create("p", "subtitle", t("Practice counting fu: work out this winning hand's fu, then tap your answer. Dora don't change fu, so none are shown.")),
    guide,
    quiz,
  );

  const show = () => {
    const question = randomFuQuestion(rules, random);
    const choices = create("div", "fuquiz-choices");
    choices.setAttribute("role", "group");
    choices.setAttribute("aria-label", t("How many fu?"));
    const result = create("div", "fuquiz-result");
    result.setAttribute("aria-live", "polite");
    const streakLine = create("p", "fuquiz-streak", t("{count} in a row · {right} of {answered} right", { count: streak, right, answered }));

    for (const fu of FU_CHOICES) {
      const button = create("button", "fuquiz-choice", String(fu));
      button.type = "button";
      button.addEventListener("click", () => {
        const correct = fu === question.fu;
        answered += 1;
        if (correct) {
          right += 1;
          streak += 1;
        } else {
          streak = 0;
        }
        for (const choice of choices.querySelectorAll<HTMLButtonElement>("button")) {
          choice.disabled = true;
          if (choice.textContent === String(question.fu)) choice.classList.add("fuquiz-right");
        }
        if (!correct) button.classList.add("fuquiz-wrong");
        const verdict = create(
          "p",
          `fuquiz-verdict ${correct ? "fuquiz-verdict-right" : "fuquiz-verdict-wrong"}`,
          correct ? t("Correct: {fu} fu.", { fu: question.fu }) : t("Not quite: this hand is {fu} fu.", { fu: question.fu }),
        );
        const explain = create("div", "fuquiz-explain");
        explain.append(create("p", "fuquiz-wait", t("Wait: {wait}", { wait: question.wait })), fuBreakdown(question));
        const next = create("button", "fuquiz-next", t("Next hand"));
        next.type = "button";
        next.addEventListener("click", show);
        result.replaceChildren(verdict, explain, next);
        streakLine.textContent = t("{count} in a row · {right} of {answered} right", { count: streak, right, answered });
        next.focus();
      });
      choices.append(button);
    }

    quiz.replaceChildren(
      create("p", "fuquiz-situation", situation(question)),
      handView(question),
      create("h3", "", t("How many fu?")),
      choices,
      result,
      streakLine,
    );
  };
  show();
}
