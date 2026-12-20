/**
 * Best discard for your own hand: enter a closed hand (13 tiles plus the one just drawn), its dora
 * indicators, and the situation (winds, turn, threat, South 4 scores). The advisor (advisor.ts)
 * weighs speed, value, your place, and danger; the plain speed-only ranking is kept below it.
 */
import { adviseDiscard, estimateOpponents, type AdvisorResult, type AdvisorSituation, type DiscardPlan, type Goal, type HandGuess, type Opponent, type OpponentStatus } from "./advisor";
import { discardOptions, optionList, shanten, shantenLabel } from "./efficiency";
import { t } from "./i18n";
import type { Turn } from "./pushFold";
import type { Rules } from "./rules";
import { tilePalette } from "./tilePalette";
import { isRedFive, kindOf, plainCode, sortTiles, tileName, WINDS, type TileCode, type Wind } from "./tiles";
import { buildSegmented, create, renderTile } from "./ui";
import { undoButton, undoHistory } from "./undoHistory";

const HAND_SIZE = 14;
const MAX_INDICATORS = 5;
const SHOWN_PLANS = 5;

const WIND_LABELS: Record<Wind, string> = { east: t("East"), south: t("South"), west: t("West"), north: t("North") };
const thousands = (value: number) => Math.round(value).toLocaleString("en-US");
const percent = (share: number) => `${Math.round(share * 100)}%`;
/** Like percent, with a decimal under 10% so small chances of reaching a goal can be told apart. */
const goalPercent = (share: number) => (share > 0 && share < 0.1 ? `${(share * 100).toFixed(1)}%` : percent(share));
const GOAL_NAMES: Record<"1" | "2" | "3", string> = { "1": t("1st place"), "2": t("2nd or better place"), "3": t("3rd or better place") };

/** "A", "A or B", or "A, B, or C". */
function oneOf(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return t("{first} or {second}", { first: names[0], second: names[1] });
  return t("{list}, or {last}", { list: names.slice(0, -1).join(t(", ")), last: names.at(-1)! });
}

/** What the Live game knows about the table, seen from your seat. */
export interface LiveTable {
  seatWind: Wind;
  roundWind: Wind;
  /** Yours, then the players on your right, across, and on your left. */
  scores: number[];
  /** Whether the players on your right, across, and on your left declared riichi this hand. */
  riichi: boolean[];
  names: string[];
  /** With no "Me" in the game: the name of the player whose hand this is (shown instead of "You"). */
  selfName: string | null;
  allLast: boolean;
  /** Changes with each new hand, so the last hand's tiles and reads are cleared. */
  handKey: string;
}

/**
 * Builds the advisor in `container`. With `live`, it follows the Live game: call `refresh` after the
 * game changes to fill in winds, scores, South 4, and riichi (and start fresh on a new hand).
 */
export function initDiscardAdvisor(container: HTMLElement, rules: Rules, live: (() => LiveTable | null) | null = null): { refresh: () => void } {
  let tiles: TileCode[] = [];
  let dora: TileCode[] = [];
  let target: "hand" | "dora" = "hand";
  const history = undoHistory(
    () => ({ tiles, dora }),
    (saved) => ({ tiles, dora } = saved),
  );
  const choices = {
    seatWind: "south" as Wind,
    roundWind: "east" as Wind,
    turn: "middle" as Turn,
    allLast: "no" as "yes" | "no",
    goal: "points" as "points" | "1" | "2" | "3",
  };
  /** Yours, then the players on your right, across, and on your left. */
  const scores = [25000, 25000, 25000, 25000];
  const players: Opponent[] = [0, 1, 2].map(() => ({ status: "none", shows: { dora: false, dragons: false, oneSuit: false }, guess: "auto" }));

  const felt = create("div", "table-felt");
  const status = create("p", "status");
  status.setAttribute("aria-live", "polite");
  const palette = create("div", "palette");
  const clear = create("button", "reset", t("Clear all tiles"));
  clear.type = "button";
  const result = create("div", "advisor-result");
  result.setAttribute("aria-live", "polite");

  const say = (message: string, isError = false) => {
    status.textContent = message;
    status.classList.toggle("status-error", isError);
  };

  function addTile(code: TileCode): void {
    const all = [...tiles, ...dora];
    if (isRedFive(code) && all.includes(code)) return say(t("The {tile} is already used.", { tile: tileName(code) }), true);
    if (all.filter((other) => kindOf(other) === kindOf(code)).length >= 4) {
      return say(t("All four {tile} tiles are already used.", { tile: tileName(plainCode(code)) }), true);
    }
    if (target === "dora") {
      if (dora.length >= MAX_INDICATORS) return say(t("There are at most {count} dora indicators.", { count: MAX_INDICATORS }), true);
      history.remember();
      dora = [...dora, code];
      say(t("Added {tile} as a dora indicator.", { tile: tileName(code) }));
      return update();
    }
    if (tiles.length >= HAND_SIZE) return say(t("The hand has {count} tiles. Tap a tile in the hand to remove it.", { count: HAND_SIZE }), true);
    history.remember();
    tiles = sortTiles([...tiles, code]);
    const left = HAND_SIZE - tiles.length;
    say(left > 0 ? t("Added {tile}. {count} more to go.", { tile: tileName(code), count: left }) : t("Hand complete: see the best discard below."));
    update();
  }

  clear.addEventListener("click", () => {
    history.remember();
    tiles = [];
    dora = [];
    say(t("Cleared."));
    update();
  });

  const remover = (list: "tiles" | "dora", index: number, code: TileCode) => () => {
    history.remember();
    if (list === "tiles") tiles = tiles.filter((_, other) => other !== index);
    else dora = dora.filter((_, other) => other !== index);
    say(t("Removed {tile}.", { tile: tileName(code) }));
    update();
  };

  function renderHand(): void {
    const header = create("div", "felt-header");
    const caption = create("div", "felt-caption");
    caption.append(
      create("span", "felt-count", t("Hand {count}/{needed}", { count: tiles.length, needed: HAND_SIZE })),
      create("span", "felt-hint", t("Tap a tile on the table to remove it")),
      undoButton(history, () => {
        say(t("Undid the last change."));
        update();
      }),
    );
    const doraBox = create("div", "indicator-box");
    const doraTiles = create("div", "indicator-tiles");
    doraTiles.append(...dora.map((code, index) => renderTile(code, remover("dora", index, code))));
    doraBox.append(create("span", "felt-label", t("Dora")), doraTiles);
    header.append(caption, doraBox);
    const strip = create("div", "wait-strip");
    strip.style.setProperty("--slots", String(HAND_SIZE));
    strip.append(
      ...tiles.map((code, index) => renderTile(code, remover("tiles", index, code))),
      ...Array.from({ length: HAND_SIZE - tiles.length }, () => create("span", "tile-slot")),
    );
    felt.replaceChildren(header, strip);
  }

  // ---- The situation: a small table you tap seats on ----
  type SeatKey = "table" | "you" | 0 | 1 | 2;
  const SEAT_POSITIONS = [t("Right"), t("Across"), t("Left")];
  /** Player names from the Live game, when there is one. */
  let liveNames: string[] = [];
  let selfName: string | null = null;
  /** Whether the advisor is following a Live game (which then supplies the round, South 4, and winds). */
  let followingGame = false;
  const seatName = (index: number) => liveNames[index] || SEAT_POSITIONS[index];
  const SEAT_AREAS = ["right", "across", "left"];
  let selected: SeatKey = "table";
  const situationCard = create("section", "card");
  const miniTable = create("div", "mini-table");
  miniTable.setAttribute("role", "group");
  miniTable.setAttribute("aria-label", t("The table"));
  situationCard.append(
    create("h2", "", t("The situation")),
    create("p", "hint", t("Tap a player or the middle of the table to change it. Scores count for South 4 and place goals.")),
    miniTable,
  );

  const refreshers: (() => void)[] = [];
  const segment = <K extends keyof typeof choices>(box: HTMLElement, key: K, label: string, options: { value: (typeof choices)[K]; label: string }[]) => {
    refreshers.push(buildSegmented(box, label, options, () => choices[key], (value) => (choices[key] = value), update, true));
  };
  const windOf = (seat: number) => WINDS[(WINDS.indexOf(choices.seatWind) + seat) % 4];

  function scoreField(seat: number): HTMLElement {
    const field = create("label", "pf-score");
    const input = create("input");
    input.type = "number";
    input.step = "100";
    input.inputMode = "numeric";
    input.dataset.seat = String(seat);
    input.value = String(scores[seat]);
    input.addEventListener("input", () => {
      const value = Number(input.value);
      if (input.value !== "" && Number.isFinite(value)) {
        scores[seat] = value;
        update();
      }
    });
    field.append(create("span", "", t("Score")), input);
    return field;
  }

  // One editor per spot at the table; only the selected one shows.
  const editors = new Map<SeatKey, { panel: HTMLElement; title: () => string }>();
  function addEditor(key: SeatKey, title: () => string, build: (panel: HTMLElement) => void): void {
    const panel = create("div", "seat-editor");
    const heading = create("h3", "seat-editor-title");
    panel.append(heading);
    build(panel);
    editors.set(key, { panel, title });
    situationCard.append(panel);
  }
  /** Choices a Live game already knows (round, South 4, your seat wind): hidden while following one. */
  const fromGame: HTMLElement[] = [];
  const lastRow = (panel: HTMLElement) => fromGame.push(panel.lastElementChild as HTMLElement);
  addEditor("table", () => (followingGame ? t("Turn and goal") : t("Round and goal")), (panel) => {
    segment(panel, "roundWind", t("Round wind"), [
      { value: "east", label: WIND_LABELS.east },
      { value: "south", label: WIND_LABELS.south },
    ]);
    lastRow(panel);
    segment(panel, "turn", t("Turn"), [
      { value: "early", label: t("Early (1–6)") },
      { value: "middle", label: t("Middle (7–12)") },
      { value: "late", label: t("Late (13+)") },
    ]);
    segment(panel, "goal", t("Goal for this hand"), [
      { value: "points", label: t("Most points") },
      { value: "1", label: GOAL_NAMES["1"] },
      { value: "2", label: GOAL_NAMES["2"] },
      { value: "3", label: GOAL_NAMES["3"] },
    ]);
    segment(panel, "allLast", t("South 4 (last hand)"), [
      { value: "yes", label: t("Yes") },
      { value: "no", label: t("No") },
    ]);
    lastRow(panel);
  });
  addEditor("you", () => (selfName ? t("{seat} ({wind})", { seat: selfName, wind: WIND_LABELS[choices.seatWind] }) : t("You ({wind})", { wind: WIND_LABELS[choices.seatWind] })), (panel) => {
    segment(
      panel,
      "seatWind",
      t("Your seat wind (East is the dealer)"),
      WINDS.map((wind) => ({ value: wind, label: WIND_LABELS[wind] })),
    );
    lastRow(panel);
    panel.append(scoreField(0));
  });
  const SHOWS: { key: keyof Opponent["shows"]; label: string }[] = [
    { key: "dora", label: t("Dora") },
    { key: "dragons", label: t("Dragons") },
    { key: "oneSuit", label: t("One suit") },
  ];
  players.forEach((player, index) => {
    addEditor(index as SeatKey, () => t("{seat} ({wind})", { seat: seatName(index), wind: WIND_LABELS[windOf(index + 1)] }), (panel) => {
      refreshers.push(
        buildSegmented<OpponentStatus>(
          panel,
          t("What they're doing"),
          [
            { value: "none", label: t("Quiet") },
            { value: "riichi", label: t("Riichi") },
            { value: "calls", label: t("Calls (pon/chi)") },
          ],
          () => player.status,
          (value) => (player.status = value),
          update,
          true,
        ),
      );
      const showsBox = create("div", "mt-shows");
      const chips = create("div", "mt-chips");
      chips.setAttribute("role", "group");
      chips.setAttribute("aria-label", t("Their calls show"));
      for (const { key, label } of SHOWS) {
        const chip = create("button", "mt-chip", label);
        chip.type = "button";
        chip.addEventListener("click", () => {
          player.shows[key] = !player.shows[key];
          update();
        });
        refreshers.push(() => chip.setAttribute("aria-pressed", String(player.shows[key])));
        chips.append(chip);
      }
      showsBox.append(create("span", "choice-label", t("Their calls show (tap all that apply)")), chips);
      refreshers.push(() => (showsBox.hidden = player.status !== "calls"));
      panel.append(showsBox);
      refreshers.push(
        buildSegmented<HandGuess>(
          panel,
          t("How expensive (your guess)"),
          [
            { value: "auto", label: t("Auto") },
            { value: "cheap", label: t("Cheap") },
            { value: "mid", label: t("Mid") },
            { value: "mangan", label: t("Mangan") },
            { value: "haneman", label: t("Haneman") },
            { value: "baiman", label: t("Baiman+") },
          ],
          () => player.guess,
          (value) => (player.guess = value),
          update,
        ),
      );
      // Six choices: two rows of three on a phone.
      panel.lastElementChild!.classList.add("guess-choices");
      panel.append(create("p", "hint", t("Auto uses the app's estimate. Cheap is about 2,000, Mid 5,200, Mangan 8,000, Haneman 12,000, Baiman 16,000 (×1.5 for the dealer).")), scoreField(index + 1));
    });
  });

  function select(key: SeatKey): void {
    selected = key;
    renderTable();
  }

  function renderTable(): void {
    const estimates = estimateOpponents({ seatWind: choices.seatWind, turn: choices.turn, opponents: players }, rules);
    const seat = (key: SeatKey, area: string, name: string, wind: Wind, score: number, extra: HTMLElement[]) => {
      const button = create("button", `mt-seat mt-${area}`);
      button.type = "button";
      button.setAttribute("aria-pressed", String(selected === key));
      const head = create("span", "mt-seat-name", t("{seat} · {wind}", { seat: name, wind: WIND_LABELS[wind] }));
      if (wind === "east") head.append(create("span", "mt-dealer", t("Dealer")));
      button.append(head, create("span", "mt-score", thousands(score)), ...extra);
      button.addEventListener("click", () => select(key));
      return button;
    };
    const opponentSeats = players.map((player, index) => {
      const estimate = estimates[index];
      const shown = SHOWS.filter(({ key }) => player.shows[key]).map(({ label }) => label);
      const badgeText = player.status === "riichi" ? t("Riichi") : player.status === "calls" ? (shown.length ? t("Calls: {shows}", { shows: shown.join(t(", ")) }) : t("Calls")) : t("Quiet");
      const button = seat(index as SeatKey, SEAT_AREAS[index], seatName(index), estimate.wind, scores[index + 1], [
        create("span", `mt-badge mt-badge-${player.status}`, badgeText),
        create(
          "span",
          "mt-estimate",
          (player.status === "riichi"
            ? t("Ready · ~{value}", { value: thousands(estimate.value) })
            : t("Ready ~{chance} · ~{value}", { chance: percent(estimate.readyChance), value: thousands(estimate.value) })) +
            (estimate.guessed ? ` ${t("(your guess)")}` : ""),
        ),
      ]);
      button.classList.toggle("mt-threat", player.status !== "none");
      return button;
    });
    const you = seat("you", "you", selfName || t("You"), choices.seatWind, scores[0], []);
    const center = create("button", "mt-center");
    center.type = "button";
    center.setAttribute("aria-pressed", String(selected === "table"));
    center.append(
      create("span", "mt-center-round", t("{wind} round", { wind: WIND_LABELS[choices.roundWind] }) + (choices.allLast === "yes" ? ` · ${t("South 4")}` : "")),
      create("span", "", t("{turn} turn", { turn: { early: t("Early"), middle: t("Middle"), late: t("Late") }[choices.turn] })),
      create("span", "mt-center-goal", t("Goal: {goal}", { goal: choices.goal === "points" ? t("Most points") : GOAL_NAMES[choices.goal] })),
    );
    center.addEventListener("click", () => select("table"));
    miniTable.replaceChildren(...opponentSeats, center, you);
    for (const row of fromGame) row.hidden = followingGame;
    for (const [key, { panel, title }] of editors) {
      panel.hidden = key !== selected;
      panel.querySelector(".seat-editor-title")!.textContent = title();
    }
  }

  function situation(): AdvisorSituation {
    return {
      seatWind: choices.seatWind,
      roundWind: choices.roundWind,
      doraIndicators: dora,
      turn: choices.turn,
      opponents: players,
      scores: [...scores],
      allLast: choices.allLast === "yes",
      goal: choices.goal === "points" ? "points" : (Number(choices.goal) as Goal),
    };
  }

  /** How a plan's result reads: chance of the goal, club points, or points. */
  function resultLabel(plan: DiscardPlan, advice: AdvisorResult): string {
    if (choices.goal !== "points") return t("{chance} to finish in {goal}", { chance: goalPercent(advice.goalChance(plan)), goal: GOAL_NAMES[choices.goal] });
    if (choices.allLast === "yes") return t("{value} club pts", { value: (plan.expected / 1000).toFixed(1) });
    return t("{value} pts", { value: thousands(plan.expected) });
  }

  function planRow(plan: DiscardPlan, isBest: boolean, isFastest: boolean, advice: AdvisorResult): HTMLElement {
    const row = create("li", `adv-plan${isBest ? " adv-plan-best" : ""}`);
    const head = create("div", "eff-option-head");
    const tile = create("span", "eff-discard");
    tile.append(renderTile(plan.discard));
    head.append(
      tile,
      create("span", "adv-plan-expected", resultLabel(plan, advice)),
      create("span", "eff-option-shanten", shantenLabel(Math.max(0, plan.shanten))),
      ...(isBest ? [create("span", "eff-tag", t("Best"))] : []),
      ...(isFastest ? [create("span", "eff-tag adv-tag-fast", t("Fastest"))] : []),
    );
    const details = create(
      "p",
      "adv-plan-details",
      t("Win chance about {chance} · average win about {value}", { chance: percent(plan.winChance), value: thousands(plan.averageWin) }) +
        (plan.likelyYaku.length > 0 ? ` · ${plan.likelyYaku.join(t(", "))}` : "") +
        (players.some((player) => player.status !== "none") ? ` · ${t("deal-in about {percent}", { percent: percent(plan.dealInBySeat.reduce((sum, chance) => sum + chance, 0)) })}` : ""),
    );
    row.append(head, details);
    return row;
  }

  function renderResult(): void {
    for (const refresher of refreshers) refresher();
    renderTable();
    if (tiles.length < HAND_SIZE) {
      result.replaceChildren(create("p", "hint", t("Add {count} more tile(s) to see the best discard.", { count: HAND_SIZE - tiles.length })));
      return;
    }
    const advice = adviseDiscard(tiles, situation(), rules);
    const goalName = choices.goal === "points" ? null : GOAL_NAMES[choices.goal];
    const parts: HTMLElement[] = [];
    if (shanten(tiles) === -1) parts.push(create("p", "eff-done eff-done-ready", t("These 14 tiles are already a complete hand: that's a win, if it has a yaku.")));
    const best = advice.best;
    const averagePoints = (plan: DiscardPlan) => plan.winChance * plan.averageWin;
    const ties = advice.plans
      .filter((plan) => Math.abs(plan.expected - best.expected) < 1 && Math.abs(averagePoints(plan) - averagePoints(best)) < 1 && plan.shanten === best.shanten)
      .map((plan) => plan.discard);
    if (advice.fold) {
      const banner = create("div", "pf-verdict pf-fold");
      banner.append(create("strong", "pf-verdict-title", t("Fold")), create("span", "pf-verdict-text", t("Against the riichi or calls at the table, every discard expects to lose more than folding. Discard safe tiles instead (tiles that player already discarded, or suji).")));
      parts.push(banner);
    } else {
      const banner = create("div", "pf-verdict pf-push");
      banner.append(
        create("strong", "pf-verdict-title", t("Discard {tiles}", { tiles: oneOf((ties.includes(best.discard) ? ties : [best.discard]).map(tileName)) })),
        create(
          "span",
          "pf-verdict-text",
          t("Win chance about {chance}, average win about {value} points.", { chance: percent(best.winChance), value: thousands(best.averageWin) }) +
            (best.likelyYaku.length > 0 ? ` ${t("Likely yaku: {yaku}.", { yaku: best.likelyYaku.join(t(", ")) })}` : "") +
            (goalName && !advice.goalOutOfReach ? ` ${t("About {chance} to finish in {goal} after this hand.", { chance: goalPercent(advice.goalChance(best)), goal: goalName })}` : ""),
        ),
      );
      parts.push(banner);
      if (goalName && advice.goalOutOfReach) {
        parts.push(
          create("p", "adv-why", t("No discard gives a real chance of finishing in {goal} after this hand: even the biggest likely win isn't enough. This is the discard for the most points instead.", { goal: goalName })),
        );
      } else if (goalName && advice.goalChance(best) - advice.goalChance(advice.fastest) >= 0.005) {
        parts.push(
          create(
            "p",
            "adv-why",
            t("The fastest discard is {fastest}, but its hands rarely score enough to finish in {goal} ({fastChance} versus {chance}).", {
              fastest: tileName(advice.fastest.discard),
              goal: goalName,
              fastChance: goalPercent(advice.goalChance(advice.fastest)),
              chance: goalPercent(advice.goalChance(best)),
            }),
          ),
        );
      } else if (best.discard !== advice.fastest.discard) {
        parts.push(
          create(
            "p",
            "adv-why",
            t("The fastest discard is {fastest} ({steps}, {helps} tiles help), but {best} expects more: its hands win {value} points on average versus {fastValue}.", {
              fastest: tileName(advice.fastest.discard),
              steps: shantenLabel(Math.max(0, advice.fastest.shanten)).toLowerCase(),
              helps: advice.fastest.tilesThatHelp,
              best: tileName(best.discard),
              value: thousands(best.averageWin),
              fastValue: thousands(advice.fastest.averageWin),
            }),
          ),
        );
      }
    }
    const threatSeats = [0, 1, 2].filter((index) => players[index].status !== "none");
    if (threatSeats.length > 0) {
      const plan = advice.fold ? advice.fastest : best;
      const total = plan.dealInBySeat.reduce((sum, chance) => sum + chance, 0);
      const worst = threatSeats.reduce((top, index) => (plan.dealInBySeat[index] * advice.opponents[index].value > plan.dealInBySeat[top] * advice.opponents[top].value ? index : top));
      parts.push(
        create(
          "p",
          "adv-danger",
          t("Pushing deals in about {percent} of the time. The biggest danger is {seat} ({status}, {value} if they win).", {
            percent: percent(total),
            seat: seatName(worst),
            status: players[worst].status === "riichi" ? t("riichi") : t("calls"),
            value: advice.opponents[worst].guessed
              ? t("{value} by your guess", { value: thousands(advice.opponents[worst].value) })
              : t("about {value}", { value: thousands(advice.opponents[worst].value) }),
          }),
        ),
      );
    }
    const readyPlans = advice.plans.filter((plan) => plan.shanten === 0 && plan.waits.length > 0);
    if (readyPlans.length > 0) {
      const readyList = create("ul", "adv-ready");
      for (const plan of readyPlans) {
        const row = create("li", "adv-ready-row");
        const waits = create("span", "adv-ready-waits");
        waits.append(...plan.waits.map((code) => renderTile(code)));
        row.append(
          renderTile(plan.discard),
          create("span", "adv-ready-arrow", t("→ waits on")),
          waits,
          create("span", "adv-ready-left", t("{count} left", { count: plan.waitsLeft })),
        );
        row.setAttribute(
          "aria-label",
          t("Discard {tile}: waits on {waits}, {count} left", { tile: tileName(plan.discard), waits: plan.waits.map(tileName).join(t(", ")), count: plan.waitsLeft }),
        );
        readyList.append(row);
      }
      parts.push(create("h3", "", t("Discards that make you ready")), readyList);
    }
    const list = create("ol", "adv-plans");
    list.append(...advice.plans.slice(0, SHOWN_PLANS).map((plan) => planRow(plan, plan === best, plan === advice.fastest, advice)));
    parts.push(
      create("h3", "", t("Top discards")),
      create(
        "p",
        "hint",
        goalName
          ? t("Chance to finish in {goal} after this hand, from the scores above, after the danger of pushing.", { goal: goalName })
          : choices.allLast === "yes"
            ? t("Expected result in club points (South 4: placement counts), after the danger of pushing.")
            : t("Expected points from this hand, after the danger of pushing."),
      ),
      list,
    );
    const speedOnly = create("details", "adv-speed");
    speedOnly.append(create("summary", "", t("Speed only: tiles that help each discard")), optionList(discardOptions(tiles, dora)));
    parts.push(
      speedOnly,
      create("p", "pf-footnote", t("Estimates: the app can't see the other players' hands or discards. It assumes you declare riichi with a closed hand, and adds a little for ura dora.")),
    );
    result.replaceChildren(...parts);
  }

  function update(): void {
    renderHand();
    renderResult();
  }

  const targetRow = create("div", "target-buttons");
  targetRow.setAttribute("role", "group");
  targetRow.setAttribute("aria-label", t("Tap a tile below to add it to"));
  const targetButtons = (["hand", "dora"] as const).map((value) => {
    const button = create("button", "target-button", value === "hand" ? t("Hand") : t("Dora indicator"));
    button.type = "button";
    button.addEventListener("click", () => {
      target = value;
      for (const { value: other, button: otherButton } of targetButtons) otherButton.setAttribute("aria-pressed", String(other === target));
      say(value === "dora" ? t("Tap the face-up dora indicator, not the dora itself.") : t("Adding to the hand."));
    });
    targetRow.append(button);
    return { value, button };
  });
  targetButtons[0].button.setAttribute("aria-pressed", "true");

  palette.append(tilePalette(addTile).element);
  const handHeading = create("h2", "", t("Your hand"));
  const handCard = create("section", "card");
  handCard.append(
    handHeading,
    create("p", "hint", t("Enter your closed hand (your 13 tiles plus the tile you just drew) and the dora indicator. The advisor weighs speed, hand value, your place, and danger to find the best discard.")),
    felt,
    create("span", "choice-label", t("Tap a tile below to add it to")),
    targetRow,
    status,
    palette,
    clear,
  );
  const resultCard = create("section", "card");
  resultCard.append(create("h2", "", t("Best discard")), result);
  container.replaceChildren(handCard, situationCard, resultCard);

  let handKey = "";
  function refresh(): void {
    const table = live?.();
    if (table) {
      if (table.handKey !== handKey) {
        // A new hand: last hand's tiles and reads of the other players no longer apply.
        if (handKey !== "") {
          tiles = [];
          dora = [];
          for (const player of players) Object.assign(player, { status: "none", shows: { dora: false, dragons: false, oneSuit: false }, guess: "auto" });
        }
        handKey = table.handKey;
      }
      choices.seatWind = table.seatWind;
      choices.roundWind = table.roundWind;
      choices.allLast = table.allLast ? "yes" : "no";
      table.scores.forEach((score, seat) => (scores[seat] = score));
      for (const input of situationCard.querySelectorAll<HTMLInputElement>("input[data-seat]")) input.value = String(scores[Number(input.dataset.seat)]);
      table.riichi.forEach((declared, index) => {
        if (declared) players[index].status = "riichi";
      });
      followingGame = true;
      liveNames = table.names;
      selfName = table.selfName;
    } else {
      followingGame = false;
      liveNames = [];
      selfName = null;
    }
    handHeading.textContent = selfName ? t("{name}'s hand", { name: selfName }) : t("Your hand");
    update();
  }
  refresh();
  return { refresh };
}
