/** The "Live game" view: track a game hand by hand while it's being played. */
import { readAccountGroups } from "../club/clubPreferences";
import { applyAccountLinks } from "../club/accountLinks";
import { ALL_SEMESTERS } from "../club/combineSemesters";
import { availableSemesters, loadSemester } from "../club/loadClubData";
import { playerPicker, type PickerPlayer } from "../club/playerPicker";
import { SOURCE_LABELS, type GameSource } from "../journal/journalData";
import { loadGames, saveGames } from "../journal/journalStorage";
import { sortGames } from "../journal/journalData";
import type { Rules } from "../rules";
import { calculateScore } from "../scoring";
import { language, t } from "../i18n";
import { card, create, formatDate, payerLabel, table } from "../ui";
import {
  deleteHand,
  finalResult,
  handName,
  liveState,
  replaceHand,
  roundName,
  scoreProgression,
  seatWind,
  typedPointsProblems,
  toLoggedGame,
  WIND_NAMES,
  type HandRecord,
  type LiveEvent,
  type LiveGame,
  type LivePlayer,
  type LiveState,
  type SeatIndex,
  type TypedPoints,
} from "./liveGame";
import { loadLiveGame, saveLiveGame } from "./liveStorage";
import { discordSharePanel } from "../discordShare";
import { initDiscardAdvisor, type LiveTable } from "../discardAdvisor";
import { WINDS } from "../tiles";
import { checkTypedPayment } from "./paymentCheck";
import { progressionChart } from "./progressionChart";
import { whatItTakes, type HandNeeded, type PassTarget } from "./placeNeeds";

const SEATS: SeatIndex[] = [0, 1, 2, 3];
/** Wind characters on the seat badges (simplified 东 in Chinese). */
const WIND_KANJI = language() === "zh" ? ["东", "南", "西", "北"] : ["東", "南", "西", "北"];
const PLACE_NAMES = ["1st", "2nd", "3rd", "4th"];
const FU_CHOICES = [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110];
/** Han buttons; 13+ is kazoe yakuman under the club rules. */
const HAN_CHOICES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

type Action = "riichi" | "win" | "draw" | "chonbo" | "discard" | "end" | null;

interface WinDraft {
  /** Work out the payment from han and fu, or type the points. */
  mode: "calculate" | "type";
  typed: TypedPoints;
  winner: SeatIndex | null;
  /** null = tsumo, undefined = not chosen yet. */
  from: SeatIndex | null | undefined;
  han: number | null;
  fu: number;
  yakumanCount: number;
}

const thousands = (value: number) => Math.round(value).toLocaleString("en-US");
/** "1 win", "3 wins" */
const signed = (value: number) => (value > 0 ? `+${thousands(value)}` : value < 0 ? `−${thousands(-value)}` : "±0");

function today(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function button(label: string, onClick: () => void, className = ""): HTMLButtonElement {
  const element = create("button", className, label);
  element.type = "button";
  element.addEventListener("click", onClick);
  return element;
}

function choiceRow(label: string, ...buttons: HTMLElement[]): HTMLElement {
  const row = create("div", "live-choice");
  const group = create("div", "target-buttons");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", label);
  group.append(...buttons);
  row.append(create("span", "choice-label", label), group);
  return row;
}

function choiceButton(label: string, selected: boolean, onClick: () => void, disabled = false): HTMLButtonElement {
  const element = button(label, onClick, "target-button");
  element.setAttribute("aria-pressed", String(selected));
  element.disabled = disabled;
  return element;
}

/** Sets up the Live game view. `openCalculator` switches to the score calculator. */
export function initLiveTab(container: HTMLElement, rules: Rules, openCalculator: () => void): () => void {
  let game = loadLiveGame();
  let action: Action = null;
  let win: WinDraft = { mode: "type", typed: {}, winner: null, from: undefined, han: null, fu: 30, yakumanCount: 0 };
  let tenpai = new Set<SeatIndex>();
  let message = "";
  /** The recorded hand being edited (its index in the hand history), with its draft riichi and result. */
  let editing: { hand: number; kind: "win" | "draw" | "chonbo"; riichi: Set<SeatIndex>; confirmDelete: boolean } | null = null;
  const NEW_WIN: WinDraft = { mode: "type", typed: {}, winner: null, from: undefined, han: null, fu: 30, yakumanCount: 0 };
  /** The table as the best-discard advisor sees it; null when there's no hand in progress or you aren't playing. */
  let tableNow: LiveTable | null = null;
  // Made once, so your tiles and taps on it stay put while the screen redraws after each hand.
  const advisorBox = create("details", "live-advisor");
  const advisorBody = create("div", "live-advisor-body");
  /** When the game has no "Me": whose hand the advisor is for, so it can still follow the game. */
  const advisorSeatRow = create("div", "live-advisor-seat");
  let advisorSeat: SeatIndex = 0;
  /** Whose place "What it takes" is about; null means you (or the first seat when you aren't playing). */
  let needsSeat: SeatIndex | null = null;
  const advisorSummary = create("summary", "live-advisor-summary");
  advisorBox.append(advisorSummary, advisorSeatRow, advisorBody);
  const advisor = initDiscardAdvisor(advisorBody, rules, () => tableNow);
  /** Club members for the name boxes at a club game, loaded the first time they're needed. */
  let clubPlayers: PickerPlayer[] = [];
  let clubPlayersRequested = false;
  /** Whether the Live game view has been opened: club data isn't loaded before then. */
  let shown = false;
  function loadClubPlayers(): void {
    if (clubPlayersRequested) return;
    clubPlayersRequested = true;
    const semesters = availableSemesters();
    if (semesters.length === 0) return;
    void loadSemester(semesters.length > 1 ? ALL_SEMESTERS : semesters[0]).then((data) => {
      const linked = applyAccountLinks(data, readAccountGroups());
      clubPlayers = linked.players.map((player) => ({ id: player.id, name: player.name, games: player.gamesPlayed }));
      if (!game) render();
    });
  }
  const setup = {
    date: today(),
    source: "club" as GameSource,
    names: ["", "", "", ""],
    clubIds: [null, null, null, null] as (string | null)[],
    me: 0 as SeatIndex | null,
  };

  function save(next: LiveGame | null): void {
    // A different game: its seats are new, so go back to following you.
    if (next?.id !== game?.id) {
      needsSeat = null;
      advisorSeat = 0;
    }
    game = next;
    if (!saveLiveGame(next)) message = t("This browser wouldn't save the game; it will be lost if the page closes.");
  }

  /** Records a hand's result, or, while editing, replaces the edited hand with it. */
  function record(event: LiveEvent, note: string): void {
    if (!game) return;
    if (editing) {
      const before = liveState(game, rules).hands;
      const hand = before[editing.hand];
      const next = replaceHand(game, hand, [...editing.riichi], event);
      save(next);
      const dropped = before.length - liveState(next, rules).hands.length;
      message =
        dropped > 0
          ? t("Updated {round}. Every later hand was recalculated. The game now ends sooner, so {count} later hand(s) no longer count.", { round: hand.round, count: dropped })
          : t("Updated {round}. Every later hand was recalculated.", { round: hand.round });
      editing = null;
    } else {
      save({ ...game, events: [...game.events, event] });
      message = note;
    }
    action = null;
    render();
  }

  /** The record button's label: "Save changes" while editing a hand. */
  const recordLabel = (label: string) => (editing ? (label === t("Record anyway") ? t("Save anyway") : t("Save changes")) : label);

  /** Opens a recorded hand for editing, with the win, draw, or chonbo panel filled in from it. */
  function startEditing(index: number, hand: HandRecord): void {
    const result = hand.result;
    if (result.type === "riichi") return;
    editing = { hand: index, kind: result.type, riichi: new Set(hand.riichi), confirmDelete: false };
    win =
      result.type === "win"
        ? {
            mode: result.points ? "type" : "calculate",
            typed: { ...result.points },
            winner: result.winner,
            from: result.from,
            han: result.points ? null : result.han,
            fu: result.points ? 30 : result.fu,
            yakumanCount: result.points ? 0 : result.yakumanCount,
          }
        : { ...NEW_WIN, typed: {} };
    tenpai = new Set(result.type === "draw" ? result.tenpai : []);
    action = null;
    message = "";
    render();
    container.querySelector(".live-edit")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ---- Starting a game ----

  function setupView(): HTMLElement[] {
    const section = card(
      t("Start a live game"),
      create(
        "p",
        "hint",
        setup.source === "club"
          ? t("Pick the four players from the club's members (or type a guest's name) in seat order, starting with the first dealer (East), and mark which one is you.")
          : t("Type the four players' names in seat order, starting with the first dealer (East), and mark which one is you."),
      ),
    );
    const dateField = create("label", "journal-field");
    const dateInput = create("input");
    dateInput.type = "date";
    dateInput.value = setup.date;
    dateInput.addEventListener("input", () => (setup.date = dateInput.value));
    dateField.append(create("span", "choice-label", t("Date")), dateInput);
    section.append(
      dateField,
      choiceRow(
        t("Where"),
        ...(Object.keys(SOURCE_LABELS) as GameSource[]).map((source) =>
          choiceButton(t(SOURCE_LABELS[source]), setup.source === source, () => {
            setup.source = source;
            render();
          }),
        ),
      ),
    );
    for (const seat of SEATS) {
      const row = create("div", "live-seat-setup");
      // At the club: pick from the club's members (or type a guest's name). Elsewhere: type the names.
      let nameInput: HTMLElement;
      if (setup.source === "club") {
        if (shown) loadClubPlayers();
        nameInput = playerPicker({
          players: clubPlayers,
          label: t("{wind} player", { wind: WIND_NAMES[seat] }),
          placeholder: t("Pick or type a name"),
          initialText: setup.names[seat],
          onSelect: (player) => {
            setup.names[seat] = player.name;
            setup.clubIds[seat] = player.id;
          },
          onTextChange: (text) => {
            setup.names[seat] = text;
            setup.clubIds[seat] = null;
          },
        });
      } else {
        const typed = create("input", "live-name-input");
        typed.type = "text";
        typed.autocomplete = "off";
        typed.placeholder = t("Type a name");
        typed.value = setup.names[seat];
        typed.setAttribute("aria-label", t("{wind} player", { wind: WIND_NAMES[seat] }));
        typed.addEventListener("input", () => {
          setup.names[seat] = typed.value;
          setup.clubIds[seat] = null;
        });
        nameInput = typed;
      }
      const meLabel = create("label", "live-me");
      const meInput = create("input");
      meInput.type = "radio";
      meInput.name = "live-me";
      meInput.checked = setup.me === seat;
      meInput.addEventListener("change", () => (setup.me = seat));
      meLabel.append(meInput, ` ${t("Me")}`);
      row.append(create("span", "live-seat-name", WIND_NAMES[seat]), nameInput, meLabel);
      section.append(row);
    }
    const notPlaying = create("label", "live-me");
    const notPlayingInput = create("input");
    notPlayingInput.type = "radio";
    notPlayingInput.name = "live-me";
    notPlayingInput.checked = setup.me === null;
    notPlayingInput.addEventListener("change", () => (setup.me = null));
    notPlaying.append(notPlayingInput, ` ${t("I'm not playing (just keeping score)")}`);
    const status = create("p", "status status-error", message);
    const start = button(t("Start game"), () => {
      const names = setup.names.map((name) => name.trim());
      const problem = names.some((name) => name === "")
        ? t("Enter a name for every seat.")
        : new Set(names.map((name) => name.toLowerCase())).size < 4
          ? t("Each player needs a different name.")
          : !/^\d{4}-\d{2}-\d{2}$/.test(setup.date)
            ? t("Pick the date.")
            : "";
      if (problem) {
        message = problem;
        render();
        return;
      }
      const players = SEATS.map((seat): LivePlayer => ({ name: names[seat], clubId: setup.source === "club" ? setup.clubIds[seat] : null })) as LiveGame["players"];
      save({ id: `${Date.now().toString(36)}`, date: setup.date, source: setup.source, players, me: setup.me, events: [] });
      message = t("Game started. Good luck!");
      render();
    }, "journal-save");
    section.append(notPlaying, status, start);
    return [section];
  }

  // ---- During the game ----

  /**
   * A square table: me (or the first dealer when I'm not playing) at the bottom, then the next
   * players counter-clockwise in turn order: right, top, left.
   */
  /**
   * The table seen from above, you at the bottom. Every seat box has the same rows: wind and place,
   * name, score, and how far ahead (▲) or behind (▼) of you they are. The dealer's wind is filled in,
   * your box is outlined, and a riichi stick is drawn under anyone who declared riichi this hand.
   */
  function boardCard(current: LiveGame, state: LiveState): HTMLElement {
    const me = current.me;
    const bottom = me ?? 0;
    const places = finalResult(state, rules).places;
    const positions = ["bottom", "right", "top", "left"];
    const board = create("div", "live-board");
    board.setAttribute("role", "group");
    board.setAttribute("aria-label", t("Table"));
    for (let offset = 0; offset < 4; offset++) {
      const seat = ((bottom + offset) % 4) as SeatIndex;
      const wind = seatWind(seat, state.dealer);
      const isDealer = seat === state.dealer;
      const inRiichi = state.riichiThisHand.includes(seat);
      const side = create(
        "div",
        `live-seat live-seat-${positions[offset]}${isDealer ? " live-seat-dealer" : ""}${seat === me ? " live-seat-me" : ""}`,
      );

      const badges = create("div", "live-seat-badges");
      const windBadge = create("span", `live-wind${isDealer ? " live-wind-dealer" : ""}`, WIND_KANJI[wind]);
      windBadge.title = isDealer ? t("{wind} seat (dealer)", { wind: WIND_NAMES[wind] }) : t("{wind} seat", { wind: WIND_NAMES[wind] });
      badges.append(windBadge, create("span", `live-place live-place-${places[seat]}`, t(PLACE_NAMES[places[seat] - 1])));
      side.append(badges);

      const labels = [isDealer ? t("Dealer") : "", seat === me ? t("You") : ""].filter(Boolean);
      side.append(create("span", "live-seat-label", labels.length > 0 ? labels.join(" · ") : WIND_NAMES[wind]));
      const nameLine = create("span", "live-player", current.players[seat].name);
      nameLine.title = current.players[seat].name;
      side.append(nameLine, create("span", "live-score", thousands(state.scores[seat])));

      if (me !== null && seat !== me) {
        const difference = state.scores[seat] - state.scores[me];
        const vsYou =
          difference > 0
            ? create("span", "live-vs live-vs-ahead", `▲ ${thousands(difference)}`)
            : difference < 0
              ? create("span", "live-vs live-vs-behind", `▼ ${thousands(-difference)}`)
              : create("span", "live-vs", t("= tied"));
        vsYou.title = difference > 0 ? t("Ahead of you") : difference < 0 ? t("Behind you") : t("Tied with you");
        side.append(vsYou);
      } else {
        side.append(create("span", "live-vs", me === null ? "" : t("your score")));
      }

      // Every box keeps room for the riichi stick, so all four stay the same size.
      const riichiSlot = create("span", `live-riichi${inRiichi ? "" : " live-riichi-empty"}`);
      if (inRiichi) {
        const stick = create("span", "live-riichi-stick");
        stick.setAttribute("aria-hidden", "true");
        riichiSlot.append(stick, create("span", "live-riichi-label", t("Riichi")));
      }
      side.append(riichiSlot);
      side.setAttribute(
        "aria-label",
        [
          `${current.players[seat].name}${seat === me ? ` (${t("you")})` : ""}`,
          WIND_NAMES[wind],
          isDealer ? t("Dealer") : "",
          t(PLACE_NAMES[places[seat] - 1]),
          thousands(state.scores[seat]),
          inRiichi ? t("Riichi") : "",
        ]
          .filter(Boolean)
          .join(t(", ")),
      );
      board.append(side);
    }

    const middle = create("div", "live-board-center");
    middle.append(create("span", "live-round", state.finished ? t("Game over") : roundName(state)));
    const counters = create("div", "live-center-counters");
    const counter = (className: string, value: number, label: string) => {
      const item = create("span", `live-counter ${className}`);
      item.append(create("strong", "", String(value)), create("span", "", label));
      return item;
    };
    counters.append(counter("live-counter-honba", state.honba, t("honba")), counter("live-counter-sticks", state.riichiSticks, t("sticks")));
    middle.append(counters);
    board.append(middle);

    const legend = create("p", "stat-note live-board-legend");
    legend.append(
      `${formatDate(current.date)} · ${t(SOURCE_LABELS[current.source])}. ${t("Seats go counter-clockwise in turn order; the filled wind is the dealer.")} `,
      create("span", "live-vs-ahead", t("▲ ahead of you")),
      " · ",
      create("span", "live-vs-behind", t("▼ behind you")),
    );
    return card("", board, legend);
  }

  function actionButtons(state: LiveState): HTMLElement {
    const row = create("div", "live-actions");
    const choose = (next: Action) => () => {
      action = action === next ? null : next;
      win = { ...NEW_WIN, typed: {} };
      tenpai = new Set();
      message = "";
      render();
    };
    if (!state.finished) {
      row.append(
        button(t("Riichi"), choose("riichi"), action === "riichi" ? "live-action live-action-on" : "live-action"),
        button(t("Win"), choose("win"), action === "win" ? "live-action live-action-on" : "live-action"),
        button(t("Draw"), choose("draw"), action === "draw" ? "live-action live-action-on" : "live-action"),
        button(t("Chonbo"), choose("chonbo"), action === "chonbo" ? "live-action live-action-on" : "live-action"),
      );
    }
    const undo = button(t("Undo last"), () => {
      if (!game || game.events.length === 0) return;
      save({ ...game, events: game.events.slice(0, -1) });
      action = null;
      message = t("Undid the last entry.");
      render();
    });
    undo.disabled = !game || game.events.length === 0;
    row.append(undo);
    return row;
  }

  function riichiPanel(current: LiveGame, state: LiveState): HTMLElement {
    return card(
      t("Who declared riichi?"),
      create("p", "hint", t("They put a {points}-point stick on the table.", { points: thousands(rules.riichiStickPoints) })),
      choiceRow(
        t("Player"),
        ...SEATS.map((seat) =>
          choiceButton(
            current.players[seat].name,
            false,
            () => record({ type: "riichi", player: seat }, t("{name} declared riichi.", { name: current.players[seat].name })),
            state.riichiThisHand.includes(seat),
          ),
        ),
      ),
    );
  }

  function winPanel(current: LiveGame, state: LiveState): HTMLElement {
    const names = current.players.map((player) => player.name);
    const section = card(t("Who won, and how much?"));
    section.append(
      choiceRow(
        t("Winner"),
        ...SEATS.map((seat) =>
          choiceButton(names[seat], win.winner === seat, () => {
            win.winner = seat;
            win.typed = {};
            if (win.from === seat) win.from = undefined;
            render();
          }),
        ),
      ),
    );
    if (win.winner !== null) {
      section.append(
        choiceRow(
          t("How"),
          choiceButton(t("Tsumo (self-draw)"), win.from === null, () => {
            win.from = null;
            win.typed = {};
            render();
          }),
          ...SEATS.filter((seat) => seat !== win.winner).map((seat) =>
            choiceButton(t("Ron from {name}", { name: names[seat] }), win.from === seat, () => {
              win.from = seat;
              win.typed = {};
              render();
            }),
          ),
        ),
      );
    }
    if (win.winner !== null && win.from !== undefined) {
      section.append(
        choiceRow(
          t("Score"),
          choiceButton(t("Type the points"), win.mode === "type", () => {
            win.mode = "type";
            render();
          }),
          choiceButton(t("Calculate (han + fu)"), win.mode === "calculate", () => {
            win.mode = "calculate";
            render();
          }),
        ),
      );
    }
    if (win.winner !== null && win.from !== undefined && win.mode === "type") {
      section.append(...typedPointsFields(current, state));
    }
    if (win.winner !== null && win.from !== undefined && win.mode === "calculate") {
      section.append(
        choiceRow(
          t("Han"),
          ...HAN_CHOICES.map((han) =>
            choiceButton(han === 13 ? "13+" : String(han), win.han === han && win.yakumanCount === 0, () => {
              win.han = han;
              win.yakumanCount = 0;
              render();
            }),
          ),
          choiceButton(t("Yakuman"), win.yakumanCount === 1, () => {
            win.yakumanCount = 1;
            win.han = 13;
            render();
          }),
          choiceButton(t("{count}x Yakuman", { count: 2 }), win.yakumanCount === 2, () => {
            win.yakumanCount = 2;
            win.han = 13;
            render();
          }),
        ),
      );
      if (win.han !== null && win.han <= 4 && win.yakumanCount === 0) {
        section.append(
          choiceRow(
            t("Fu"),
            ...FU_CHOICES.map((fu) =>
              choiceButton(String(fu), win.fu === fu, () => {
                win.fu = fu;
                render();
              }),
            ),
          ),
        );
      }
      section.append(
        create("p", "hint", t("Not sure of the han or fu? Work it out in the Score calculator, then come back; this game is saved.")),
        button(t("Open the Score calculator"), openCalculator),
      );
    }
    if (win.winner !== null && win.from !== undefined && win.han !== null && win.mode === "calculate") {
      const winner = win.winner;
      const isDealer = winner === state.dealer;
      const result = calculateScore(
        { han: win.han, fu: win.fu, yakumanCount: win.yakumanCount },
        { isDealer, winType: win.from === null ? "tsumo" : "ron", honba: state.honba, riichiSticks: state.riichiSticks },
        rules,
      );
      const payments = result.payments.map((payment) => `${payerLabel(payment.payer)} ${thousands(payment.amount)}`).join(t(", "));
      const name = handName(win.han, win.fu, win.yakumanCount, rules);
      section.append(
        create(
          "p",
          "distribution-you",
          [
            t("{name}: {hand}.", { name: isDealer ? `${names[winner]} (${t("Dealer")})` : names[winner], hand: name }),
            t("Pays: {payments}.", { payments }),
            state.honba > 0 ? t("Includes {count} honba.", { count: state.honba }) : "",
            state.riichiSticks > 0 ? t("Plus {count} riichi stick(s) from the table.", { count: state.riichiSticks }) : "",
            t("{name} gains {points}.", { name: names[winner], points: thousands(result.totalGained) }),
          ]
            .filter(Boolean)
            .join(" "),
        ),
      );
      const event: LiveEvent = { type: "win", winner, from: win.from, han: win.han, fu: win.fu, yakumanCount: win.yakumanCount };
      section.append(button(recordLabel(t("Record this win")), () => record(event, t("Recorded: {name} won, {hand}.", { name: names[winner], hand: name })), "journal-save"));
    }
    return section;
  }

  /**
   * Boxes for typing a win's payments (without honba), with a per-payer preview that adds honba,
   * a check that the amounts are a payment a real hand can make, and the record button.
   */
  function typedPointsFields(current: LiveGame, state: LiveState): HTMLElement[] {
    const winner = win.winner!;
    const winType = win.from === null ? "tsumo" : "ron";
    const isDealer = winner === state.dealer;
    const honbaRon = state.honba * rules.honbaPoints;
    const honbaEach = honbaRon / 3;
    const fields: [keyof TypedPoints, string][] =
      winType === "ron"
        ? [["ron", t("{name} pays", { name: current.players[win.from as SeatIndex].name })]]
        : isDealer
          ? [["all", t("Each player pays")]]
          : [["dealer", t("The dealer pays")], ["nonDealer", t("Each non-dealer pays")]];
    const honbaHint =
      state.honba === 0
        ? t("No honba this hand.")
        : winType === "ron"
          ? t("{count} honba adds {points}, paid by the discarder.", { count: state.honba, points: thousands(honbaRon) })
          : t("{count} honba adds {points} to each player's payment.", { count: state.honba, points: thousands(honbaEach) });
    const parts: HTMLElement[] = [
      create("p", "hint", t("Type the hand's own payment, without honba or riichi sticks (as on a score chart). {honba} Those are added for you.", { honba: honbaHint })),
    ];
    const checkLine = create("p", "status");
    const preview = create("p", "distribution-you");
    const problemsLine = create("p", "status status-error");
    const inputs = new Map<keyof TypedPoints, HTMLInputElement>();
    const recordButton = button(recordLabel(t("Record this win")), () => {
      const problems = typedPointsProblems(win.typed, winType, isDealer);
      if (problems.length > 0) {
        problemsLine.textContent = problems.join(" ");
        return;
      }
      const event: LiveEvent = { type: "win", winner, from: win.from as SeatIndex | null, han: 0, fu: 0, yakumanCount: 0, points: { ...win.typed } };
      record(event, t("Recorded: {name} won (typed points).", { name: current.players[winner].name }));
    }, "journal-save");
    const withHonba = (base: number, honba: number) =>
      honba > 0 ? t("{base} + {honba} honba = {total}", { base: thousands(base), honba: thousands(honba), total: thousands(base + honba) }) : thousands(base);
    /** Fills the boxes with a suggested payment, e.g. "1,000 / 2,000" (non-dealer / dealer). */
    const useSuggestion = (suggestion: string) => {
      const amounts = suggestion.split(" / ").map((amount) => Number(amount.replace(/,/g, "")));
      const values: Partial<Record<keyof TypedPoints, number>> =
        winType === "ron" ? { ron: amounts[0] } : isDealer ? { all: amounts[0] } : { nonDealer: amounts[0], dealer: amounts[1] };
      for (const [field, value] of Object.entries(values) as [keyof TypedPoints, number][]) {
        win.typed[field] = value;
        inputs.get(field)!.value = String(value);
      }
      updatePreview();
    };
    const updatePreview = () => {
      problemsLine.textContent = "";
      checkLine.replaceChildren();
      checkLine.className = "status";
      if (typedPointsProblems(win.typed, winType, isDealer).length > 0) {
        preview.textContent = "";
        recordButton.textContent = recordLabel(t("Record this win"));
        return;
      }
      const check = checkTypedPayment(win.typed, winType, isDealer, rules);
      if (check.valid) {
        checkLine.className = "status status-ok";
        checkLine.textContent = t("✓ A real payment: {hands}.", { hands: `${check.hands.slice(0, 4).join(t(", "))}${check.hands.length > 4 ? t(", ") + "…" : ""}` });
      } else {
        checkLine.className = "status status-warning";
        checkLine.append(`${t("⚠ No hand pays exactly this under the club rules. Did you mean:")} `);
        check.suggestions.forEach((suggestion, index) => {
          if (index > 0) checkLine.append(t(", "));
          checkLine.append(button(suggestion, () => useSuggestion(suggestion), "link-button"));
        });
        if (winType === "tsumo" && !isDealer) checkLine.append(` ${t("(non-dealer / dealer)")}`);
      }
      recordButton.textContent = recordLabel(check.valid ? t("Record this win") : t("Record anyway"));
      const payers =
        winType === "ron"
          ? [t("{name} pays {amount}", { name: current.players[win.from as SeatIndex].name, amount: withHonba(win.typed.ron!, honbaRon) })]
          : isDealer
            ? [t("Each player pays {amount}", { amount: withHonba(win.typed.all!, honbaEach) })]
            : [
                t("The dealer pays {amount}", { amount: withHonba(win.typed.dealer!, honbaEach) }),
                t("Each non-dealer pays {amount}", { amount: withHonba(win.typed.nonDealer!, honbaEach) }),
              ];
      const total =
        (winType === "ron" ? win.typed.ron! : isDealer ? win.typed.all! * 3 : win.typed.dealer! + win.typed.nonDealer! * 2) +
        honbaRon +
        state.riichiSticks * rules.riichiStickPoints;
      preview.textContent = [
        `${payers.join(t("; "))}.`,
        state.riichiSticks > 0 ? t("Plus {count} riichi stick(s) from the table.", { count: state.riichiSticks }) : "",
        t("{name} gains {points}.", { name: current.players[winner].name, points: thousands(total) }),
      ]
        .filter(Boolean)
        .join(" ");
    };
    for (const [field, label] of fields) {
      const wrapper = create("label", "journal-field");
      const input = create("input");
      input.type = "number";
      input.inputMode = "numeric";
      input.step = "100";
      input.min = "100";
      input.placeholder = t("e.g. {example}", { example: field === "ron" ? 3900 : field === "dealer" ? 2000 : 1000 });
      input.value = win.typed[field] === undefined ? "" : String(win.typed[field]);
      input.addEventListener("input", () => {
        win.typed[field] = input.value === "" ? undefined : Number(input.value);
        updatePreview();
      });
      inputs.set(field, input);
      wrapper.append(create("span", "choice-label", t("{label} (without honba)", { label })), input);
      parts.push(wrapper);
    }
    updatePreview();
    parts.push(checkLine, preview, problemsLine, recordButton);
    return parts;
  }

  function drawPanel(current: LiveGame, state: LiveState): HTMLElement {
    const names = current.players.map((player) => player.name);
    const list = [...tenpai].sort();
    const payment =
      list.length === 0 || list.length === 4
        ? t("No tenpai payments.")
        : t("Each tenpai player gets {gets}; each noten player pays {pays}.", { gets: thousands(3000 / list.length), pays: thousands(3000 / (4 - list.length)) });
    const dealerNext = list.includes(state.dealer) ? t("The dealer is tenpai, so the dealer repeats.") : t("The dealer is noten, so the deal moves on.");
    return card(
      t("Exhaustive draw: who was tenpai?"),
      choiceRow(
        t("Tenpai"),
        ...SEATS.map((seat) =>
          choiceButton(names[seat], tenpai.has(seat), () => {
            if (tenpai.has(seat)) tenpai.delete(seat);
            else tenpai.add(seat);
            render();
          }),
        ),
      ),
      create("p", "distribution-you", `${payment} ${dealerNext} ${t("Riichi sticks stay on the table.")}`),
      button(recordLabel(t("Record the draw")), () => record({ type: "draw", tenpai: list as SeatIndex[] }, t("Recorded the draw.")), "journal-save"),
    );
  }

  /** While editing a chonbo hand, the player who made it. */
  function editedChonbo(): SeatIndex | null {
    if (!game || !editing) return null;
    const result = liveState(game, rules).hands[editing.hand]?.result;
    return result?.type === "chonbo" ? result.player : null;
  }

  function chonboPanel(current: LiveGame): HTMLElement {
    return card(
      t("Chonbo: who made the mistake?"),
      create("p", "hint", t("They pay 3,000 to each other player, riichi sticks from this hand go back, and the hand is replayed.")),
      choiceRow(
        t("Player"),
        ...SEATS.map((seat) =>
          choiceButton(current.players[seat].name, editedChonbo() === seat, () =>
            record({ type: "chonbo", player: seat }, t("Recorded a chonbo by {name}.", { name: current.players[seat].name })),
          ),
        ),
      ),
    );
  }

  /**
   * Editing a recorded hand: who declared riichi and what happened (win, draw, or chonbo), using the
   * same panels as recording, set up as that hand was (its dealer, honba, and sticks).
   */
  function editPanel(current: LiveGame, state: LiveState): HTMLElement {
    const edit = editing!;
    const hand = state.hands[edit.hand];
    // The hand as it stood when its result happened: earlier events plus the edited riichi.
    const riichiEvents = [...edit.riichi].sort().map((player): LiveEvent => ({ type: "riichi", player }));
    const context = liveState({ ...current, events: [...current.events.slice(0, hand.firstEvent), ...riichiEvents] }, rules);
    const names = current.players.map((player) => player.name);
    const section = card(
      hand.honba > 0 ? t("Edit {round} · {count} honba", { round: hand.round, count: hand.honba }) : t("Edit {round}", { round: hand.round }),
      create("p", "hint", t("{name} was the dealer. Change what happened; every later hand is replayed with the new scores, dealer, and honba.", { name: names[hand.dealer] })),
      choiceRow(
        t("Riichi"),
        ...SEATS.map((seat) =>
          choiceButton(names[seat], edit.riichi.has(seat), () => {
            if (edit.riichi.has(seat)) edit.riichi.delete(seat);
            else edit.riichi.add(seat);
            render();
          }),
        ),
      ),
      choiceRow(
        t("Result"),
        ...(["win", "draw", "chonbo"] as const).map((kind) =>
          choiceButton(kind === "win" ? t("Win") : kind === "draw" ? t("Draw") : t("Chonbo"), edit.kind === kind, () => {
            edit.kind = kind;
            render();
          }),
        ),
      ),
    );
    section.classList.add("live-edit");
    const body = create("div", "live-edit-body");
    body.append(edit.kind === "win" ? winPanel(current, context) : edit.kind === "draw" ? drawPanel(current, context) : chonboPanel(current));
    const buttons = create("div", "journal-buttons");
    buttons.append(
      button(edit.confirmDelete ? t("Yes, delete {round}", { round: hand.round }) : t("Delete this hand"), () => {
        if (!edit.confirmDelete) {
          edit.confirmDelete = true;
          render();
          return;
        }
        save(deleteHand(current, hand));
        message = t("Deleted {round} ({summary}). Every later hand was recalculated.", { round: hand.round, summary: hand.summary });
        editing = null;
        render();
      }, edit.confirmDelete ? "journal-delete-confirm" : ""),
      button(t("Cancel"), () => {
        editing = null;
        message = "";
        render();
      }),
    );
    section.append(body, buttons);
    return section;
  }

  /**
   * The smallest hand you need to pass each player ahead of you (blue group), and each player behind
   * you needs to pass you (orange group): one row per player, one tile per way of winning.
   */
  function whatItTakesCard(current: LiveGame, state: LiveState): HTMLElement {
    const title = t("What it takes");
    const me = needsSeat ?? current.me ?? 0;
    const name = (seat: SeatIndex) => current.players[seat].name;
    /** Whether the card is about you (so it says "you"), or about another player by name. */
    const isYou = me === current.me;
    const focus = name(me);
    const picker = choiceRow(
      t("For whom?"),
      ...SEATS.map((seat) =>
        choiceButton(seat === current.me ? t("{name} (you)", { name: name(seat) }) : name(seat), seat === me, () => {
          needsSeat = seat;
          render();
        }),
      ),
    );
    const place = (seat: SeatIndex) => 1 + state.scores.filter((score) => score > state.scores[seat]).length;
    const SIZE_NAMES = ["", t("Below mangan"), t("Mangan"), t("Haneman"), t("Baiman"), t("Sanbaiman or more")];

    /** One way of winning: label, the hand (big), what it pays, and a 5-dot size meter. */
    const tile = (label: string, need: HandNeeded, mine: boolean) => {
      const element = create("div", `live-need-tile${need.size === 0 ? " live-need-none" : ""}`);
      element.append(create("span", "live-need-way", label));
      if (need.size === 0) {
        element.append(create("strong", "live-need-hand", mine ? t("Out of reach") : t("Safe")), create("span", "live-need-pay", t("No hand is enough")));
        return element;
      }
      const [first, ...others] = need.hands;
      element.append(create("strong", "live-need-hand", first));
      if (others.length > 0) element.append(create("span", "live-need-or", t("or {hands}", { hands: others.slice(0, 2).join(t(", ")) })));
      element.append(create("span", "live-need-pay", need.payment));
      const meter = create("span", "live-need-meter");
      meter.setAttribute("role", "img");
      meter.setAttribute("aria-label", t("Hand size: {size}", { size: SIZE_NAMES[need.size] }));
      meter.title = SIZE_NAMES[need.size];
      for (let dot = 1; dot <= 5; dot++) meter.append(create("i", dot <= need.size ? "on" : ""));
      element.append(meter);
      return element;
    };

    const row = (target: PassTarget, mine: boolean) => {
      const other = mine ? target.target : target.chaser;
      const element = create("div", "live-need-row");
      const heading = create("div", "live-need-who");
      const gap = target.gap === 0 ? (isYou ? t("tied with you") : t("tied with {name}", { name: focus })) : mine ? t("{points} ahead", { points: thousands(target.gap) }) : t("{points} behind", { points: thousands(target.gap) });
      heading.append(
        create("span", `place-badge place-${place(other)}`, String(place(other))),
        create("strong", "", name(other)),
        create("span", "live-need-gap", other === state.dealer ? `${gap} · ${t("Dealer")}` : gap),
      );
      const tiles = create("div", "live-need-tiles");
      tiles.append(
        tile(t("Tsumo"), target.needs.tsumo, mine),
        tile(mine ? t("Ron {name}", { name: name(other) }) : isYou ? t("Ron you") : t("Ron {name}", { name: focus }), target.needs.direct, mine),
        tile(t("Ron other"), target.needs.other, mine),
      );
      element.append(heading, tiles);
      return element;
    };

    const group = (className: string, heading: string, note: string, rows: HTMLElement[]) => {
      const element = create("div", `live-need-group ${className}`);
      element.append(create("h3", "", heading), create("p", "hint", note), ...rows);
      return element;
    };

    const { toPass, toPassMe } = whatItTakes(state, me, rules);
    const intro = [
      state.dealer === me
        ? isYou
          ? t("You're the dealer, so your wins pay more.")
          : t("{name} is the dealer, so their wins pay more.", { name: focus })
        : t("{name} is the dealer.", { name: name(state.dealer) }),
      state.honba > 0 || state.riichiSticks > 0 ? t("Includes {honba} honba and {sticks} riichi stick(s) on the table.", { honba: state.honba, sticks: state.riichiSticks }) : "",
      t("“Ron other” means winning off one of the other two players. A tie doesn't count as passing. Amounts are before honba. Dots show hand size: 1 below mangan, 2 mangan, 3 haneman, 4 baiman, 5 sanbaiman or more."),
    ].filter(Boolean);

    const parts: HTMLElement[] = [picker, create("p", "hint", intro.join(" "))];
    parts.push(
      group(
        "live-need-up",
        isYou ? t("↑ You moving up") : t("↑ {name} moving up", { name: focus }),
        toPass.length === 0
          ? isYou
            ? t("You're in 1st place.")
            : t("{name} is in 1st place.", { name: focus })
          : isYou
            ? t("The smallest hand that gets you past each player.")
            : t("The smallest hand that gets {name} past each player.", { name: focus }),
        toPass.map((target) => row(target, true)),
      ),
    );
    if (toPassMe.length > 0) {
      parts.push(
        group(
          "live-need-down",
          isYou ? t("↓ Who could pass you") : t("↓ Who could pass {name}", { name: focus }),
          isYou ? t("The smallest hand each player needs to get past you.") : t("The smallest hand each player needs to get past {name}.", { name: focus }),
          toPassMe.map((target) => row(target, false)),
        ),
      );
    }
    return card(title, ...parts);
  }

  /** Everyone's score after each hand. "You" are the ink line; the others get blue, orange, and green. */
  function progressionCard(current: LiveGame, state: LiveState): HTMLElement {
    return card(t("Score progression"), progressionChart(current.players.map((player) => player.name), scoreProgression(state), current.me));
  }

  function historyCard(current: LiveGame, state: LiveState): HTMLElement {
    const list = create("ol", "game-list");
    for (const [index, hand] of [...state.hands.entries()].reverse()) {
      const item = create("li", `game-row${editing?.hand === index ? " live-hand-editing" : ""}`);
      item.append(
        create("div", "game-row-top", `${hand.honba > 0 ? t("{round} · {count} honba", { round: hand.round, count: hand.honba }) : hand.round} — ${hand.summary}`),
        create(
          "div",
          "game-row-table",
          SEATS.filter((seat) => hand.changes[seat] !== 0)
            .map((seat) => `${current.players[seat].name} ${signed(hand.changes[seat])}`)
            .join(" · ") + (hand.riichi.length > 0 ? ` · ${t("Riichi")}: ${hand.riichi.map((seat) => current.players[seat].name).join(t(", "))}` : ""),
        ),
      );
      if (hand.problem) item.append(create("p", "status status-warning", `⚠ ${hand.problem}`));
      const edit = button(editing?.hand === index ? t("Editing…") : t("Edit"), () => startEditing(index, hand), "live-hand-edit");
      edit.disabled = editing?.hand === index;
      item.append(edit);
      list.append(item);
    }
    return card(t("Hands ({count})", { count: state.hands.length }), create("p", "hint", t("Tap Edit to fix any hand; later hands update to match.")), list);
  }

  function finalCard(current: LiveGame, state: LiveState): HTMLElement {
    const result = finalResult(state, rules);
    const section = card(
      state.finished ? t("Final result") : t("Final result (ended early)"),
      table(
        [t("Place"), t("Player"), t("Score"), t("Club points")],
        result.order.map((seat) => [
          t(PLACE_NAMES[result.places[seat] - 1]),
          current.players[seat].name + (seat === current.me ? " ★" : ""),
          thousands(result.scores[seat]),
          `${result.points[seat] > 0 ? "+" : ""}${result.points[seat].toFixed(1)}`,
        ]),
      ),
      create("p", "stat-note", t("Leftover riichi sticks went to 1st place. Club points: (score − 25,000) ÷ 1,000 plus +45 / +5 / −15 / −35.")),
      discordSharePanel(current.players.map((player) => player.name), result.scores),
    );
    const logged = toLoggedGame(current, state, rules);
    const buttons = create("div", "journal-buttons");
    if (logged) {
      buttons.append(
        button(t("Save to My games and finish"), () => {
          saveGames(sortGames([...loadGames(), logged]));
          save(null);
          const riichiCount = logged.riichi.won + logged.riichi.dealtIn + logged.riichi.draw + logged.riichi.otherWon;
          message = t("Saved to My games: {place} with {score}, {riichi} riichi, {wins} win(s), {dealIns} deal-in(s). Open Logged games to add notes or link it to the club result.", {
            place: t(PLACE_NAMES[logged.place - 1]),
            score: thousands(logged.score),
            riichi: riichiCount,
            wins: logged.ronWins + logged.tsumoWins,
            dealIns: logged.dealIns,
          });
          render();
        }, "journal-save"),
      );
    }
    buttons.append(
      button(t("Finish without saving"), () => {
        save(null);
        message = t("Game finished (not saved to My games).");
        render();
      }),
    );
    section.append(buttons);
    return section;
  }

  function confirmCard(text: string, confirmLabel: string, onConfirm: () => void): HTMLElement {
    const buttons = create("div", "journal-buttons");
    buttons.append(
      button(confirmLabel, onConfirm, "journal-delete-confirm"),
      button(t("Keep playing"), () => {
        action = null;
        render();
      }),
    );
    return card("", create("p", "status-error", text), buttons);
  }

  function gameView(current: LiveGame): HTMLElement[] {
    const state = liveState(current, rules);
    const ended = state.finished || action === "end";
    const parts: HTMLElement[] = [boardCard(current, state)];
    if (message) parts.push(create("p", "status live-message", message));
    if (editing && !state.hands[editing.hand]) editing = null;
    if (editing) {
      parts.push(editPanel(current, state));
    } else if (state.finished) {
      parts.push(finalCard(current, state));
    } else {
      parts.push(actionButtons(state));
      if (action === "riichi") parts.push(riichiPanel(current, state));
      if (action === "win") parts.push(winPanel(current, state));
      if (action === "draw") parts.push(drawPanel(current, state));
      if (action === "chonbo") parts.push(chonboPanel(current));
      if (action === "end") parts.push(finalCard(current, state));
    }
    // Whose hand the advisor is for: you, or (with no "Me" in this game) the player chosen above it.
    const me = current.me ?? advisorSeat;
    // Playing: your own hand. Just keeping score: any player's hand, to simulate their choices.
    advisorSummary.textContent = current.me === null ? t("Hand: best discard") : t("My hand: best discard");
    advisorSeatRow.replaceChildren(
      ...(current.me === null
        ? [
            choiceRow(
              t("Simulate whose hand?"),
              ...SEATS.map((seat) =>
                choiceButton(current.players[seat].name, seat === advisorSeat, () => {
                  advisorSeat = seat;
                  render();
                }),
              ),
            ),
          ]
        : []),
    );
    // The others in turn order from that seat: on the right, across, on the left.
    const others = [1, 2, 3].map((step) => ((me + step) % 4) as SeatIndex);
    tableNow = ended
      ? null
      : {
            selfName: current.me === null ? current.players[me].name : null,
            seatWind: WINDS[seatWind(me, state.dealer)],
            roundWind: WINDS[state.round],
            scores: [state.scores[me], ...others.map((seat) => state.scores[seat])],
            riichi: others.map((seat) => state.riichiThisHand.includes(seat)),
            names: others.map((seat) => current.players[seat].name),
            // South 4 (or later, when the dealer keeps going): placement decides what matters.
            allLast: state.round === 1 && state.handNumber >= 4,
            handKey: `${state.round}-${state.handNumber}-${state.honba}`,
          };
    advisor.refresh();
    if (!ended) parts.push(advisorBox, whatItTakesCard(current, state));
    parts.push(progressionCard(current, state));
    // The list of hands (to review or edit them) appears once there's at least one.
    if (state.hands.length > 0) parts.push(historyCard(current, state));
    const manage = create("div", "journal-buttons");
    if (!ended) {
      manage.append(button(t("End the game now"), () => {
        action = "end";
        message = "";
        render();
      }));
    }
    manage.append(button(t("Discard this game"), () => {
      action = "discard";
      render();
    }));
    parts.push(manage);
    if (action === "discard") {
      parts.push(
        confirmCard(t("Discard this game? Its hands can't be recovered."), t("Yes, discard"), () => {
          save(null);
          action = null;
          message = t("Game discarded.");
          render();
        }),
      );
    }
    return parts;
  }

  function render(): void {
    container.replaceChildren(...(game ? gameView(game) : setupView()));
  }

  render();
  return () => {
    shown = true;
    render();
  };
}
