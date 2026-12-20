/** The "Winning tiles" tool: enter a hand (with any chi, pon, or kan) and see every tile that completes it, and what each pays. */
import type { Rules } from "./rules";
import { closedTilesNeeded, tilesForCall, type Call, type CallType, type RiichiStatus, type WinContext } from "./tileHand";
import { isRedFive, kindOf, parseTiles, plainCode, sortTiles, tileName, WINDS, type TileCode, type Wind } from "./tiles";
import { buildSegmented, create, renderTile } from "./ui";
import { t } from "./i18n";
import { tilePalette } from "./tilePalette";
import { undoButton, undoHistory } from "./undoHistory";
import { waitResults } from "./waitList";
import { findWaits } from "./waits";

const WIND_LABELS: Record<Wind, string> = { east: t("East"), south: t("South"), west: t("West"), north: t("North") };
const MAX_INDICATORS = 5;
type Target = "hand" | "dora" | CallType;
const MAX_CALLS = 4;
const TARGETS: { value: Target; label: string }[] = [
  { value: "hand", label: t("Hand") },
  { value: "dora", label: t("Dora indicator") },
  { value: "chi", label: t("Chi") },
  { value: "pon", label: t("Pon") },
  { value: "open_kan", label: t("Kan") },
  { value: "closed_kan", label: t("Closed kan") },
];
const CALL_LABELS: Record<CallType, string> = { chi: t("Chi"), pon: t("Pon"), open_kan: t("Open kan"), closed_kan: t("Closed kan") };

export function initWaitCalculator(container: HTMLElement, rules: Rules): void {
  let tiles: TileCode[] = [];
  let doraIndicators: TileCode[] = [];
  let calls: Call[] = [];
  let target: Target = "hand";
  const history = undoHistory(
    () => ({ tiles, doraIndicators, calls, target }),
    (saved) => ({ tiles, doraIndicators, calls, target } = saved),
  );
  const context: Omit<WinContext, "winType"> = {
    seatWind: "south",
    roundWind: "east",
    riichi: "riichi",
    ippatsu: false,
    lastTile: false,
    rinshan: false,
    chankan: false,
    firstDraw: false,
    honba: 0,
    riichiSticks: 0,
  };

  const handCard = create("section", "card");
  handCard.append(
    create("h2", "", t("Your hand")),
    create("p", "hint", t("Tap tiles to build your hand before the winning tile. Add chi, pon, or kan with the call buttons. You'll see every tile that wins and what it pays.")),
  );
  const felt = create("div", "table-felt");
  const targetRow = create("div", "target-buttons");
  targetRow.setAttribute("role", "group");
  targetRow.setAttribute("aria-label", t("Tap a tile below to add it to"));
  const status = create("p", "status");
  status.setAttribute("aria-live", "polite");
  const palette = create("div", "palette");
  const clear = create("button", "reset", t("Clear all tiles"));
  clear.type = "button";
  // Typing the hand in short notation (e.g. 123m456p789s11z22p) sets it in one go.
  const typeForm = create("form", "type-hand");
  const typeLabel = create("label", "type-hand-label", t("Or type the hand"));
  const typeInput = create("input", "type-hand-input");
  typeInput.id = "type-hand-input";
  typeLabel.htmlFor = typeInput.id;
  typeInput.placeholder = "e.g. 123m456p789s11z22p";
  typeInput.autocomplete = "off";
  typeInput.autocapitalize = "off";
  typeInput.spellcheck = false;
  const typeButton = create("button", "journal-save", t("Use"));
  typeButton.type = "submit";
  const typeRow = create("div", "type-hand-row");
  typeRow.append(typeInput, typeButton);
  typeForm.append(
    typeLabel,
    typeRow,
    create("p", "hint", t("Numbers then the suit: m man, p pin, s sou, z honors (1–4 East–North, 5 white, 6 green, 7 red). 0 is a red five.")),
  );
  typeForm.addEventListener("submit", (event) => {
    event.preventDefault();
    applyTypedHand(typeInput.value);
  });
  handCard.append(felt, typeForm, targetRow, status, palette, clear);

  const situationCard = create("section", "card");
  situationCard.append(create("h2", "", t("Situation")));

  const resultCard = create("section", "card");
  resultCard.append(create("h2", "", t("Winning tiles")));
  const results = create("div", "wait-results");
  results.setAttribute("aria-live", "polite");
  resultCard.append(results);

  const layout = create("div", "tiles-layout");
  const mainColumn = create("div", "tiles-column");
  const sideColumn = create("div", "tiles-column");
  mainColumn.append(handCard);
  sideColumn.append(resultCard, situationCard);
  layout.append(mainColumn, sideColumn);
  container.append(layout);

  const say = (message: string, isError = false) => {
    status.textContent = message;
    status.classList.toggle("status-error", isError);
  };

  /** Why this tile can't be added (all copies used), or null. */
  function copiesProblem(code: TileCode): string | null {
    return copiesProblemFor([code]);
  }

  /** Why these tiles can't all be added (not enough copies left), or null. */
  function copiesProblemFor(adding: TileCode[]): string | null {
    const used = [...tiles, ...calls.flatMap((call) => call.tiles), ...doraIndicators];
    for (const code of adding) {
      if (isRedFive(code) && used.includes(code)) return t("The {tile} is already used.", { tile: tileName(code) });
      if ([...used, ...adding].filter((other) => kindOf(other) === kindOf(code)).length > 4) return t("All four {tile} tiles are already used.", { tile: tileName(plainCode(code)) });
    }
    return null;
  }

  const handSize = () => closedTilesNeeded(calls.length);

  /** Replaces the hand with typed tiles, if they're the right number and copies are available. */
  function applyTypedHand(text: string): void {
    let typed: TileCode[];
    try {
      typed = parseTiles(text.trim());
    } catch (error) {
      return say(t("That isn't a hand ({problem}). Write numbers then the suit, like 123m456p.", { problem: error instanceof Error ? error.message : "?" }), true);
    }
    if (typed.length !== handSize()) {
      return say(t("That's {count} tile(s); the hand needs {needed}.", { count: typed.length, needed: handSize() }), true);
    }
    const repeatedRed = typed.find((code) => isRedFive(code) && typed.filter((other) => other === code).length > 1);
    if (repeatedRed) return say(t("There's only one {tile}.", { tile: tileName(repeatedRed) }), true);
    const previous = tiles;
    tiles = [];
    const problem = copiesProblemFor(typed);
    if (problem) {
      tiles = previous;
      return say(problem, true);
    }
    history.remember();
    tiles = sortTiles(typed);
    target = "hand";
    say(t("Hand set: {count} tiles. The winning tiles are shown.", { count: typed.length }));
    update();
  }
  const isOpen = () => calls.some((call) => call.type !== "closed_kan");

  function addCall(type: CallType, code: TileCode): void {
    if (calls.length >= MAX_CALLS) return say(t("A hand can have at most 4 calls."), true);
    const callTiles = tilesForCall(type, code);
    if (typeof callTiles === "string") return say(callTiles, true);
    const problem = copiesProblemFor(callTiles);
    if (problem) return say(problem, true);
    const extra = tiles.length - closedTilesNeeded(calls.length + 1);
    if (extra > 0) return say(t("Remove {count} tile(s) from the hand first: with this call it holds {needed}.", { count: extra, needed: closedTilesNeeded(calls.length + 1) }), true);
    history.remember();
    calls = [...calls, { type, tiles: callTiles }];
    say(t("Added {call}: {tiles}. The hand now holds {count} tiles.", { call: CALL_LABELS[type], tiles: callTiles.map(tileName).join(", "), count: handSize() }));
    target = "hand";
    update();
  }

  function addTile(code: TileCode): void {
    if (target !== "hand" && target !== "dora") return addCall(target, code);
    const problem = copiesProblem(code);
    if (problem) return say(problem, true);
    if (target === "dora") {
      if (doraIndicators.length >= MAX_INDICATORS) return say(t("There are at most {count} dora indicators.", { count: MAX_INDICATORS }), true);
      history.remember();
      doraIndicators = [...doraIndicators, code];
      say(t("Added {tile} as a dora indicator.", { tile: tileName(code) }));
    } else {
      if (tiles.length >= handSize()) return say(t("The hand has {count} tiles. Tap a tile in the hand to remove it.", { count: handSize() }), true);
      history.remember();
      tiles = sortTiles([...tiles, code]);
      const left = handSize() - tiles.length;
      say(left > 0 ? t("Added {tile}. {count} more to go.", { tile: tileName(code), count: left }) : t("Hand complete: the winning tiles are shown."));
    }
    update();
  }

  const hints: Partial<Record<Target, string>> = {
    hand: t("Adding to the hand."),
    dora: t("Tap the face-up dora indicator, not the dora itself."),
    chi: t("Tap the lowest tile of the chi. Tap a red five for 3-4-red 5."),
    pon: t("Tap the tile you called pon on."),
    open_kan: t("Tap the tile you called kan on."),
    closed_kan: t("Tap the tile of your closed kan."),
  };
  const targetButtons = TARGETS.map(({ value, label }) => {
    const button = create("button", "target-button", label);
    button.type = "button";
    button.addEventListener("click", () => {
      target = value;
      say(hints[value] ?? "");
      update();
    });
    targetRow.append(button);
    return { value, button };
  });

  palette.append(tilePalette(addTile).element);

  clear.addEventListener("click", () => {
    history.remember();
    tiles = [];
    doraIndicators = [];
    calls = [];
    target = "hand";
    say(t("Cleared."));
    update();
  });

  const windOptions = WINDS.map((wind) => ({ value: wind, label: WIND_LABELS[wind] }));
  const refreshers = [
    buildSegmented(situationCard, t("Your seat wind (East is the dealer)"), windOptions, () => context.seatWind, (value) => (context.seatWind = value), update, true),
    buildSegmented(situationCard, t("Round wind"), windOptions, () => context.roundWind, (value) => (context.roundWind = value), update, true),
    buildSegmented<RiichiStatus>(
      situationCard,
      t("Riichi"),
      [
        { value: "riichi", label: t("Riichi") },
        { value: "none", label: t("No riichi") },
      ],
      () => context.riichi,
      (value) => (context.riichi = value),
      update,
      true,
    ),
  ];

  const riichiNote = create("p", "hint");
  situationCard.append(riichiNote);

  function renderHand(): void {
    const header = create("div", "felt-header");
    const caption = create("div", "felt-caption");
    caption.append(
      create("span", "felt-count", t("Hand {count}/{needed}", { count: tiles.length, needed: handSize() })),
      create("span", "felt-hint", t("Tap a tile on the table to remove it")),
      undoButton(history, () => {
        say(t("Undid the last change."));
        update();
      }),
    );
    const doraBox = create("div", "indicator-box");
    const doraTiles = create("div", "indicator-tiles");
    doraTiles.append(
      ...doraIndicators.map((code, index) =>
        renderTile(code, () => {
          history.remember();
          doraIndicators = doraIndicators.filter((_, other) => other !== index);
          say(t("Removed {tile} from {place}.", { tile: tileName(code), place: t("the dora indicators") }));
          update();
        }),
      ),
    );
    doraBox.append(create("span", "felt-label", t("Dora")), doraTiles);
    header.append(caption, doraBox);

    const strip = create("div", "wait-strip");
    strip.style.setProperty("--slots", String(handSize()));
    strip.append(
      ...tiles.map((code, index) =>
        renderTile(code, () => {
          history.remember();
          tiles = tiles.filter((_, other) => other !== index);
          say(t("Removed {tile}.", { tile: tileName(code) }));
          update();
        }),
      ),
      ...Array.from({ length: Math.max(0, handSize() - tiles.length) }, () => create("span", "tile-slot")),
    );
    const parts: HTMLElement[] = [header, strip];
    if (calls.length > 0) {
      const callArea = create("div", "hand-calls");
      callArea.append(
        ...calls.map((call) => {
          const group = create("div", "call-group");
          const callTiles = create("div", "call-tiles");
          callTiles.append(...call.tiles.map((code) => renderTile(code)));
          const remove = create("button", "call-remove", `${CALL_LABELS[call.type]} ×`);
          remove.type = "button";
          remove.setAttribute("aria-label", t("Remove {call}", { call: CALL_LABELS[call.type] }));
          remove.addEventListener("click", () => {
            history.remember();
            calls = calls.filter((other) => other !== call);
            // Fewer calls means more closed tiles, so nothing in the hand needs removing.
            say(t("Removed: {call}. The hand now holds {count} tiles.", { call: CALL_LABELS[call.type], count: handSize() }));
            update();
          });
          group.append(callTiles, remove);
          return group;
        }),
      );
      parts.push(callArea);
    }
    felt.replaceChildren(...parts);
  }

  function renderResults(): void {
    const missing = handSize() - tiles.length;
    if (missing > 0) {
      results.replaceChildren(create("p", "hint", t("Add {count} more tile(s) to see which tiles win.", { count: missing })));
      return;
    }
    if (missing < 0) {
      results.replaceChildren(create("p", "status status-error", t("With {calls} call(s) the hand holds {needed} tiles. Remove {count}.", { calls: calls.length, needed: handSize(), count: -missing })));
      return;
    }
    // You can't riichi with an open hand, whatever the riichi switch says.
    const waits = findWaits(tiles, calls, doraIndicators, { ...context, riichi: isOpen() ? "none" : context.riichi }, rules);
    results.replaceChildren(...waitResults(waits, { isDealer: context.seatWind === "east", isOpen: isOpen() }));
  }

  function update(): void {
    for (const { value, button } of targetButtons) button.setAttribute("aria-pressed", String(value === target));
    for (const refresh of refreshers) refresh();
    riichiNote.textContent = isOpen() ? t("You have an open call, so riichi doesn't count.") : "";
    riichiNote.hidden = !isOpen();
    renderHand();
    renderResults();
  }

  say(t("Tap tiles below to build your hand."));
  update();
}
