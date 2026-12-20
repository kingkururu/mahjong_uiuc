/** The "Tiles" tab: build the hand from tiles and let the engine find the yaku and fu. */
import type { Rules } from "./rules";
import {
  closedTilesNeeded,
  scoreTileHand,
  tilesForCall,
  type Call,
  type CallType,
  type RiichiStatus,
  type TileHand,
  type WinContext,
} from "./tileHand";
import {
  isRedFive,
  kindOf,
  plainCode,
  sortTiles,
  tileName,
  WINDS,
  type TileCode,
  type Wind,
} from "./tiles";
import {
  buildCounter,
  buildSegmented,
  create,
  renderTile,
  scoreHeadline,
  showBreakdown,
  showMessage,
  showScore,
} from "./ui";
import { t } from "./i18n";
import { tilePalette } from "./tilePalette";
import { undoButton, undoHistory } from "./undoHistory";
import { waitResults } from "./waitList";
import { findWaits } from "./waits";

type Target = "hand" | "winning" | "dora" | "ura" | CallType;

const TARGET_GROUPS: { heading: string; targets: { value: Target; label: string }[] }[] = [
  {
    heading: t("Tap a tile below to add it to"),
    targets: [
      { value: "hand", label: t("Hand") },
      { value: "winning", label: t("Winning tile") },
      { value: "dora", label: t("Dora indicator") },
      { value: "ura", label: t("Ura indicator") },
    ],
  },
  {
    heading: t("Or add a call (tap one tile; for chi tap its lowest tile)"),
    targets: [
      { value: "chi", label: t("Chi") },
      { value: "pon", label: t("Pon") },
      { value: "open_kan", label: t("Kan") },
      { value: "closed_kan", label: t("Closed kan") },
    ],
  },
];

const CALL_LABELS: Record<CallType, string> = {
  chi: t("Chi"),
  pon: t("Pon"),
  open_kan: t("Open kan"),
  closed_kan: t("Closed kan"),
};

const WIND_LABELS: Record<Wind, string> = { east: t("East"), south: t("South"), west: t("West"), north: t("North") };
const MAX_INDICATORS = 5;

interface TileState {
  hand: TileHand;
  context: WinContext;
  target: Target;
}

function initialState(): TileState {
  return {
    hand: { closedTiles: [], winningTile: null, calls: [], doraIndicators: [], uraIndicators: [] },
    context: {
      winType: "ron",
      seatWind: "south",
      roundWind: "east",
      riichi: "none",
      ippatsu: false,
      lastTile: false,
      rinshan: false,
      chankan: false,
      firstDraw: false,
      honba: 0,
      riichiSticks: 0,
    },
    target: "hand",
  };
}

export function initTileCalculator(container: HTMLElement, rules: Rules): void {
  let state = initialState();
  const updaters: (() => void)[] = [];
  const history = undoHistory(
    () => ({ hand: state.hand, target: state.target }),
    (saved) => {
      state.hand = saved.hand;
      state.target = saved.target;
    },
  );

  // ---- Layout ----
  const handCard = create("section", "card");
  handCard.append(create("h2", "", t("1. Your hand")));
  const felt = create("div", "table-felt");
  const targetButtons = create("div", "target-groups");
  const palette = create("div", "palette");
  const status = create("p", "status");
  status.setAttribute("aria-live", "polite");
  const clearButton = create("button", "reset", t("Clear all tiles"));
  clearButton.type = "button";
  handCard.append(felt, targetButtons, status, palette, clearButton);

  // Once the hand is full, every tile that would complete it, with its score; tap one to use it.
  const waitsCard = create("section", "card");
  const waitsContent = create("div", "wait-results");
  waitsContent.setAttribute("aria-live", "polite");
  waitsCard.append(create("h2", "", t("Winning tiles")), waitsContent);

  const winCard = create("section", "card");
  winCard.append(create("h2", "", t("2. The win")));
  const moreSituations = create("details", "more-situations");
  moreSituations.append(create("summary", "", t("More situations (ippatsu, last tile, kan...)")));
  const checkboxArea = create("div", "checkboxes");
  moreSituations.append(checkboxArea);

  const tableCard = create("section", "card");
  tableCard.append(create("h2", "", t("3. On the table")));
  const counters = create("div", "counters");
  tableCard.append(counters);

  const breakdownCard = create("section", "card");
  breakdownCard.append(create("h2", "", t("How it's scored")));
  const breakdown = create("div");
  breakdownCard.append(breakdown);

  const resultBar = create("aside", "result-bar");
  resultBar.setAttribute("aria-live", "polite");
  const layout = create("div", "tiles-layout");
  const mainColumn = create("div", "tiles-column");
  const sideColumn = create("div", "tiles-column");
  mainColumn.append(handCard, waitsCard);
  sideColumn.append(winCard, tableCard, breakdownCard);
  layout.append(mainColumn, sideColumn);
  container.append(layout, resultBar);

  // ---- Adding and removing tiles ----

  function tilesInPlay(): TileCode[] {
    const { hand } = state;
    return [
      ...hand.closedTiles,
      ...(hand.winningTile ? [hand.winningTile] : []),
      ...hand.calls.flatMap((call) => call.tiles),
      ...hand.doraIndicators,
      ...hand.uraIndicators,
    ];
  }

  /** Why these tiles can't be added (not enough copies left), or null if they can. */
  function copiesProblem(adding: TileCode[], replacing: TileCode | null = null): string | null {
    const inPlay = tilesInPlay();
    if (replacing) inPlay.splice(inPlay.indexOf(replacing), 1);
    for (const code of adding) {
      if (isRedFive(code) && inPlay.includes(code)) {
        return t("The {tile} is already used.", { tile: tileName(code) });
      }
      const used = [...inPlay, ...adding].filter((other) => kindOf(other) === kindOf(code)).length;
      if (used > 4) {
        return t("All four {tile} tiles are already used.", { tile: tileName(plainCode(code)) });
      }
    }
    return null;
  }

  function say(message: string, isError = false): void {
    status.textContent = message;
    status.classList.toggle("status-error", isError);
  }

  function addTile(code: TileCode): void {
    const { hand, target } = state;
    const needed = closedTilesNeeded(hand.calls.length);
    const name = tileName(code);

    if (target === "winning") {
      const problem = copiesProblem([code], hand.winningTile);
      if (problem) return say(problem, true);
      history.remember();
      hand.winningTile = code;
      state.target = "dora";
      say(t("Winning tile: {tile}. Now add the dora indicator, if you know it.", { tile: name }));
    } else if (target === "dora" || target === "ura") {
      const indicators = target === "dora" ? hand.doraIndicators : hand.uraIndicators;
      if (indicators.length >= MAX_INDICATORS) return say(t("There are at most {count} indicators.", { count: MAX_INDICATORS }), true);
      const problem = copiesProblem([code]);
      if (problem) return say(problem, true);
      history.remember();
      indicators.push(code);
      say(target === "dora" ? t("Added {tile} as a dora indicator.", { tile: name }) : t("Added {tile} as an ura dora indicator.", { tile: name }));
    } else if (target === "hand") {
      if (hand.closedTiles.length >= needed) {
        return say(t("The hand is full. Tap a tile in the hand to remove it, or pick the winning tile."), true);
      }
      const problem = copiesProblem([code]);
      if (problem) return say(problem, true);
      history.remember();
      hand.closedTiles = sortTiles([...hand.closedTiles, code]);
      const remaining = needed - hand.closedTiles.length;
      if (remaining === 0) {
        state.target = hand.winningTile ? "dora" : "winning";
        say(hand.winningTile ? t("Hand complete.") : t("Hand complete. Now tap the winning tile."));
      } else {
        say(t("Added {tile}. {count} more to go.", { tile: name, count: remaining }));
      }
    } else {
      if (hand.calls.length >= 4) return say(t("A hand can have at most 4 calls."), true);
      const tiles = tilesForCall(target, code);
      if (typeof tiles === "string") return say(tiles, true);
      const problem = copiesProblem(tiles);
      if (problem) return say(problem, true);
      if (hand.closedTiles.length > closedTilesNeeded(hand.calls.length + 1)) {
        return say(t("Remove {count} tile(s) from the hand first.", { count: hand.closedTiles.length - closedTilesNeeded(hand.calls.length + 1) }), true);
      }
      history.remember();
      hand.calls.push({ type: target, tiles });
      say(t("Added {call}: {tiles}.", { call: CALL_LABELS[target], tiles: tiles.map(tileName).join(", ") }));
    }
    update();
  }

  function removeCall(call: Call): void {
    history.remember();
    state.hand.calls = state.hand.calls.filter((other) => other !== call);
    say(t("Removed: {call}.", { call: CALL_LABELS[call.type] }));
    update();
  }

  function removeFrom(list: TileCode[], index: number, label: string): void {
    history.remember();
    const [removed] = list.splice(index, 1);
    say(t("Removed {tile} from {place}.", { tile: tileName(removed), place: label }));
    update();
  }

  // ---- Building the controls ----

  function chooseTarget(target: Target, label: string): void {
    state.target = target;
    const hints: Partial<Record<Target, string>> = {
      chi: t("Tap the lowest tile of the chi. Tap a red five for 3-4-red 5."),
      dora: t("Tap the face-up indicator tile from the wall, not the dora itself. The app works out the dora."),
      ura: t("Tap the ura indicator (the tile under the dora indicator)."),
    };
    say(hints[target] ?? t("Adding to: {target}.", { target: label }));
    update();
  }

  for (const { heading, targets } of TARGET_GROUPS) {
    const group = create("div", "target-group");
    const buttons = create("div", "target-buttons");
    buttons.setAttribute("role", "group");
    buttons.setAttribute("aria-label", heading);
    for (const { value, label } of targets) {
      const button = create("button", "target-button", label);
      button.type = "button";
      button.dataset.target = value;
      button.addEventListener("click", () => chooseTarget(value, label));
      buttons.append(button);
    }
    group.append(create("span", "target-heading", heading), buttons);
    targetButtons.append(group);
  }

  const picker = tilePalette(addTile);
  const paletteButtons = picker.buttons;
  palette.append(picker.element);

  const windOptions = WINDS.map((wind) => ({ value: wind, label: WIND_LABELS[wind] }));
  updaters.push(
    buildSegmented(
      winCard,
      t("Your seat wind (East is the dealer)"),
      windOptions,
      () => state.context.seatWind,
      (value) => (state.context.seatWind = value),
      update,
      true,
    ),
    buildSegmented(
      winCard,
      t("Round wind"),
      windOptions,
      () => state.context.roundWind,
      (value) => (state.context.roundWind = value),
      update,
      true,
    ),
    buildSegmented(
      winCard,
      t("Won by"),
      [
        { value: "ron", label: t("Ron (discard)") },
        { value: "tsumo", label: t("Tsumo (self-draw)") },
      ],
      () => state.context.winType,
      (value) => (state.context.winType = value),
      update,
      true,
    ),
  );
  const riichiArea = create("fieldset", "plain-fieldset");
  updaters.push(
    buildSegmented<RiichiStatus>(
      riichiArea,
      t("Riichi"),
      [
        { value: "none", label: t("No riichi") },
        { value: "riichi", label: t("Riichi") },
        { value: "double", label: t("Double riichi") },
      ],
      () => state.context.riichi,
      (value) => (state.context.riichi = value),
      update,
      true,
    ),
  );
  winCard.append(riichiArea, moreSituations);

  type Flag = "ippatsu" | "lastTile" | "rinshan" | "chankan" | "firstDraw";
  const flagControls = new Map<Flag, { input: HTMLInputElement; text: HTMLElement }>();
  for (const flag of ["ippatsu", "lastTile", "rinshan", "chankan", "firstDraw"] as Flag[]) {
    const label = create("label", "checkbox-row");
    const input = create("input");
    input.type = "checkbox";
    input.addEventListener("change", () => {
      state.context[flag] = input.checked;
      update();
    });
    const text = create("span");
    label.append(input, text);
    checkboxArea.append(label);
    flagControls.set(flag, { input, text });
  }

  updaters.push(
    buildCounter(
      counters,
      {
        label: t("Honba (repeat counters)"),
        max: 20,
        get: () => state.context.honba,
        set: (value) => (state.context.honba = value),
      },
      update,
    ),
    buildCounter(
      counters,
      {
        label: t("Riichi sticks (incl. this hand's)"),
        max: 20,
        get: () => state.context.riichiSticks,
        set: (value) => (state.context.riichiSticks = value),
      },
      update,
    ),
  );

  clearButton.addEventListener("click", () => {
    history.remember();
    const context = state.context;
    state = initialState();
    state.context = context;
    say(t("Cleared all tiles. The win settings are kept."));
    update();
  });

  // ---- Refreshing the screen ----

  /** An empty dashed slot; tapping it switches to adding tiles there. */
  function emptySlot(label: string, target: Target, targetLabel: string): HTMLElement {
    const slot = create("button", "tile-slot");
    slot.type = "button";
    slot.setAttribute("aria-label", label);
    slot.classList.toggle("tile-slot-active", state.target === target);
    slot.addEventListener("click", () => chooseTarget(target, targetLabel));
    return slot;
  }

  function indicatorBox(label: string, indicators: TileCode[], target: Target, listName: string): HTMLElement {
    const box = create("div", "indicator-box");
    const tiles = create("div", "indicator-tiles");
    tiles.append(
      ...indicators.map((code, index) => renderTile(code, () => removeFrom(indicators, index, listName))),
    );
    if (indicators.length < MAX_INDICATORS) {
      tiles.append(emptySlot(t("Add {indicator} indicator", { indicator: label }), target, t("{indicator} indicator", { indicator: label })));
    }
    box.append(create("span", "felt-label", label), tiles);
    return box;
  }

  function renderHand(): void {
    const { hand } = state;
    const needed = closedTilesNeeded(hand.calls.length);

    const header = create("div", "felt-header");
    const caption = create("div", "felt-caption");
    caption.append(
      create("span", "felt-count", t("Hand {count}/{needed}", { count: hand.closedTiles.length, needed })),
      create("span", "felt-hint", t("Tap a tile on the table to remove it")),
      undoButton(history, () => {
        say(t("Undid the last change."));
        update();
      }),
    );
    const indicators = create("div", "indicator-boxes");
    indicators.append(indicatorBox(t("Dora"), hand.doraIndicators, "dora", t("the dora indicators")));
    if (state.context.riichi !== "none") {
      indicators.append(indicatorBox(t("Ura"), hand.uraIndicators, "ura", t("the ura indicators")));
    }
    header.append(caption, indicators);

    const strip = create("div", "hand-strip");
    // One grid column per closed tile, then a gap and the winning tile, so the hand stays on one line.
    strip.style.setProperty("--slots", String(needed));
    const closed = create("div", "hand-closed");
    closed.append(
      ...hand.closedTiles.map((code, index) => renderTile(code, () => removeFrom(hand.closedTiles, index, t("the hand")))),
      ...Array.from({ length: Math.max(0, needed - hand.closedTiles.length) }, () =>
        emptySlot(t("Add a tile to the hand"), "hand", t("Hand")),
      ),
    );
    const winning = create("div", "hand-winning");
    winning.append(
      hand.winningTile
        ? renderTile(
            hand.winningTile,
            () => {
              history.remember();
              say(t("Removed the winning tile."));
              hand.winningTile = null;
              update();
            },
            "tile-winning",
          )
        : emptySlot(t("Pick the winning tile"), "winning", t("Winning tile")),
      create("span", "felt-label", t("Win")),
    );
    strip.append(closed, winning);

    if (hand.calls.length > 0) {
      const calls = create("div", "hand-calls");
      calls.append(
        ...hand.calls.map((call) => {
          const group = create("div", "call-group");
          const tiles = create("div", "call-tiles");
          tiles.append(...call.tiles.map((code) => renderTile(code)));
          const remove = create("button", "call-remove", `${CALL_LABELS[call.type]} ×`);
          remove.type = "button";
          remove.setAttribute("aria-label", t("Remove {call}", { call: CALL_LABELS[call.type] }));
          remove.addEventListener("click", () => removeCall(call));
          group.append(tiles, remove);
          return group;
        }),
      );
      strip.append(calls);
    }
    felt.replaceChildren(header, strip);
  }

  function updateControls(): void {
    const { hand, context } = state;
    const isOpen = hand.calls.some((call) => call.type !== "closed_kan");
    const hasKan = hand.calls.some((call) => call.type.endsWith("kan"));

    if (isOpen) context.riichi = "none";
    riichiArea.disabled = isOpen;
    if (context.riichi === "none") {
      hand.uraIndicators = [];
      if (state.target === "ura") state.target = "dora";
    }

    const tsumo = context.winType === "tsumo";
    const flagRules: Record<Flag, { label: string; allowed: boolean }> = {
      ippatsu: { label: t("Ippatsu (won within a turn of riichi)"), allowed: context.riichi !== "none" },
      lastTile: {
        label: tsumo ? t("Drew the last tile of the wall (haitei)") : t("Won on the last discard (houtei)"),
        allowed: true,
      },
      rinshan: { label: t("Won on the tile drawn after a kan (rinshan)"), allowed: tsumo && hasKan },
      chankan: { label: t("Robbed a tile added to a kan (chankan)"), allowed: !tsumo },
      firstDraw: { label: t("Won on your first draw (tenhou/chiihou)"), allowed: tsumo && hand.calls.length === 0 },
    };
    if ((Object.keys(flagRules) as Flag[]).some((flag) => context[flag])) {
      moreSituations.open = true;
    }
    for (const [flag, { input, text }] of flagControls) {
      const { label, allowed } = flagRules[flag];
      if (!allowed) context[flag] = false;
      input.checked = context[flag];
      input.disabled = !allowed;
      text.textContent = label;
      text.parentElement!.classList.toggle("unavailable", !allowed);
    }

    for (const button of targetButtons.querySelectorAll<HTMLButtonElement>("button")) {
      const target = button.dataset.target as Target;
      button.setAttribute("aria-pressed", String(target === state.target));
      button.hidden = target === "ura" && context.riichi === "none";
    }

    const inPlay = tilesInPlay();
    for (const { code, button } of paletteButtons) {
      const used = inPlay.filter((other) => kindOf(other) === kindOf(code)).length;
      const redUsed = isRedFive(code) && inPlay.includes(code);
      button.disabled = used >= 4 || redUsed;
    }
  }

  function updateResult(): void {
    const { hand, context } = state;
    const needed = closedTilesNeeded(hand.calls.length);
    if (hand.closedTiles.length < needed || !hand.winningTile) {
      const missing = needed - hand.closedTiles.length;
      showMessage(
        resultBar,
        "empty",
        missing > 0 ? t("Add {count} more tile(s) to the hand, then the winning tile.", { count: missing }) : t("Now pick the winning tile, or tap one under Winning tiles."),
      );
      breakdown.replaceChildren(create("p", "hint", t("The score and how it's worked out will show here.")));
      return;
    }
    const result = scoreTileHand(hand, context, rules);
    if (!result.ok) {
      showMessage(resultBar, "error", result.errors[0]);
      showBreakdown(breakdown, [[t("Fix these first"), result.errors]]);
      return;
    }
    const { han, fu, fuLines, wait, score } = result.best;
    showScore(resultBar, scoreHeadline(han.han, fu, han.yakumanCount, score.limitName), score);
    showBreakdown(breakdown, [
      [han.yakumanCount > 0 ? t("Yakuman") : t("Yaku and dora: {count} han", { count: han.han }), han.lines],
      [han.yakumanCount > 0 ? "" : t("Fu: {fu}", { fu }), han.yakumanCount > 0 ? [] : [t("Wait: {wait}", { wait }), ...fuLines]],
      [t("Points"), score.steps],
    ]);
  }

  /** Shows the hand's waits while the hand is full and no winning tile is picked yet. */
  function updateWaits(): void {
    const { hand, context } = state;
    const full = hand.closedTiles.length === closedTilesNeeded(hand.calls.length);
    waitsCard.hidden = !full || hand.winningTile !== null;
    if (waitsCard.hidden) return;
    const { winType: _winType, ...situation } = context;
    const isOpen = hand.calls.some((call) => call.type !== "closed_kan");
    const waits = findWaits(hand.closedTiles, hand.calls, hand.doraIndicators, situation, rules, hand.uraIndicators);
    waitsContent.replaceChildren(
      ...waitResults(waits, {
        isDealer: context.seatWind === "east",
        isOpen,
        onPick: (tile) => {
          const problem = copiesProblem([tile]);
          if (problem) return say(problem, true);
          hand.winningTile = tile;
          state.target = "dora";
          say(t("Winning tile: {tile}. The score is worked out below.", { tile: tileName(tile) }));
          update();
          handCard.scrollIntoView({ behavior: "smooth", block: "start" });
        },
      }),
    );
  }

  function update(): void {
    updateControls();
    for (const refresh of updaters) refresh();
    renderHand();
    updateWaits();
    updateResult();
  }

  update();
}
