/** The "My games" tab: log games by hand and see stats the club site can't provide. */
import { discordSharePanel } from "../discordShare";
import { t } from "../i18n";
import { progressionPoints, STARTING_SCORE } from "../live/liveGame";
import { datedLineChart, type DatedSeries } from "../club/charts";
import { progressionChart } from "../live/progressionChart";
import { WINDS, type Wind } from "../tiles";
import { buildCounter, buildSegmented, card, create, formatDate, saveFile, statTile as tile, table, tiles } from "../ui";
import {
  backupText,
  clubPoints,
  mergeLoggedGames,
  newGameId,
  parseBackup,
  riichiTotal,
  sortGames,
  SOURCE_LABELS,
  validateGame,
  type GameSource,
  type LoggedGame,
} from "./journalData";
import { readAccountGroups, readMyPlayerId } from "../club/clubPreferences";
import { ALL_SEMESTERS } from "../club/combineSemesters";
import { availableSemesters, loadSemester } from "../club/loadClubData";
import { findClubMatch, myClubGames, type ClubGameLink } from "./clubSync";
import { handStats, MANGAN_LOSS, type FourthPlaceLoss } from "./handStats";
import { averageProgression, journalStats, liveOpponents } from "./journalStats";
import { loadGames, saveGames, unreadableGameCount } from "./journalStorage";

const PLACE_NAMES = ["1st", "2nd", "3rd", "4th"];
/** Recent club games offered to pick from in the form. */
const CLUB_GAMES_OFFERED = 8;

type ClubSyncState =
  | { status: "loading" }
  | { status: "no-data" | "no-me" | "not-found" }
  | { status: "ok"; games: ClubGameLink[] };
const WIND_NAMES: Record<Wind, string> = { east: t("East"), south: t("South"), west: t("West"), north: t("North") };

const percent = (share: number) => `${Math.round(share * 100)}%`;
const oneDecimal = (value: number) => value.toFixed(1);
const thousands = (value: number) => Math.round(value).toLocaleString("en-US");
const signedThousands = (value: number) => (Math.round(value) > 0 ? "+" : "") + thousands(value);

function today(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function blankGame(): LoggedGame {
  return {
    id: newGameId(),
    date: today(),
    source: "club",
    seat: "east",
    place: 1,
    score: 25000,
    riichi: { won: 0, dealtIn: 0, draw: 0, otherWon: 0 },
    ronWins: 0,
    tsumoWins: 0,
    dealIns: 0,
    handsWithCalls: 0,
    hands: null,
    notes: "",
    clubGame: null,
  };
}

/**
 * Sets up the tab. The returned function re-reads the saved games and redraws, for when the tab is
 * opened: the live tracker may have saved games, or Club settings may have changed, since.
 */
export function initJournalTab(container: HTMLElement): () => void {
  let games = loadGames();
  let draft = blankGame();
  /** Id of the game being edited, or null when logging a new one. */
  let editingId: string | null = null;
  let formMessage: { text: string; isError: boolean } | null = null;
  let backupMessage = "";
  /** Game whose Delete was tapped and is waiting for "Yes, delete". */
  let confirmingDeleteId: string | null = null;
  /** The player added to the average progression chart, if any. */
  let compareWith: string | null = null;
  /** Games whose full details are open. */
  const expandedIds = new Set<string>();
  let clubSync: ClubSyncState = { status: "loading" };
  /** Which "This is me" + linked accounts the club games were loaded for. */
  let clubSyncFor: string | null = null;
  /** Whether the Logged games view has been opened: club data isn't loaded before then. */
  let shown = false;

  /** Loads my official club games, again whenever "This is me" or linked accounts change. */
  function ensureClubGames(): void {
    if (!shown) return;
    const myId = readMyPlayerId();
    const groups = readAccountGroups();
    const wanted = JSON.stringify([myId, groups]);
    if (wanted === clubSyncFor) return;
    clubSyncFor = wanted;
    const semesters = availableSemesters();
    if (semesters.length === 0) {
      clubSync = { status: "no-data" };
      return;
    }
    if (!myId) {
      clubSync = { status: "no-me" };
      return;
    }
    clubSync = { status: "loading" };
    void loadSemester(semesters.length > 1 ? ALL_SEMESTERS : semesters[0]).then(
      (data) => {
        const games = myClubGames(data, myId, groups);
        clubSync = games.length > 0 ? { status: "ok", games } : { status: "not-found" };
        render();
      },
      () => {
        clubSync = { status: "no-data" };
        render();
      },
    );
  }

  function linkedKeys(exceptId: string | null): Set<string> {
    return new Set(games.filter((game) => game.id !== exceptId && game.clubGame).map((game) => game.clubGame!.key));
  }

  /** One official club game as a line of text: "Oct 14 · 3rd · 26,400 — with A 35,000 · B 30,000 · C 8,600". */
  function describeClubGame(link: ClubGameLink): string {
    return t("{date} · {place} · {score}, with {others}", {
      date: formatDate(link.date),
      place: t(PLACE_NAMES[link.place - 1]),
      score: thousands(link.score),
      others: link.others.map((other) => `${other.name} ${thousands(other.score)}`).join(" · "),
    });
  }

  /** In the form: pick one of my official club games to fill in date, place, and score. */
  function clubSyncBlock(): HTMLElement {
    const block = create("div", "club-sync");
    block.append(create("h3", "", t("From the club site")));
    if (draft.clubGame) {
      const unlink = create("button", "", t("Unlink"));
      unlink.type = "button";
      unlink.addEventListener("click", () => {
        draft.clubGame = null;
        render();
      });
      block.append(create("p", "distribution-you", t("Linked to the official result: {game}", { game: describeClubGame(draft.clubGame) })), unlink);
      return block;
    }
    const messages: Record<Exclude<ClubSyncState["status"], "ok">, string> = {
      loading: t("Loading your club games…"),
      "no-data": t("No club results are downloaded on this device yet, so you'll fill this in by hand."),
      "no-me": t("Set “This is me” on your page in Club stats to pick your club games here."),
      "not-found": t("None of your games were found in the downloaded club results."),
    };
    if (clubSync.status !== "ok") {
      block.append(create("p", "hint", messages[clubSync.status]));
      return block;
    }
    const taken = linkedKeys(editingId);
    const offered = clubSync.games.filter((game) => !taken.has(game.key)).slice(0, CLUB_GAMES_OFFERED);
    block.append(
      create(
        "p",
        "hint",
        t("Pick the game to fill in the date, your place, and your score from the official result. Don't see it? Results appear once someone enters them on the club site and the data is re-downloaded."),
      ),
    );
    if (offered.length === 0) {
      block.append(create("p", "hint", t("All of your recent club games are already logged.")));
      return block;
    }
    const list = create("ul", "club-sync-list");
    for (const link of offered) {
      const item = create("li");
      const use = create("button", "club-sync-pick", describeClubGame(link));
      use.type = "button";
      use.addEventListener("click", () => {
        draft = { ...draft, date: link.date, place: link.place as LoggedGame["place"], score: link.score, clubGame: link };
        formMessage = null;
        render();
      });
      item.append(use);
      list.append(item);
    }
    block.append(list);
    return block;
  }

  const intro = create("p", "subtitle", t("Log your own games to track what the club site can't: your seat, riichi, wins, and deal-ins. Games are saved on this device."));
  const content = create("div");
  container.append(intro, content);

  function persist(): boolean {
    if (saveGames(games)) return true;
    formMessage = { text: t("This browser wouldn't save the game (private browsing can block saving). Export a backup to keep it."), isError: true };
    return false;
  }

  // ---- Form ----

  function numberInput(label: string, value: number | null, onChange: (value: number | null) => void, options: { step: number; placeholder?: string }): HTMLElement {
    const wrapper = create("label", "journal-field");
    const input = create("input");
    input.type = "number";
    input.inputMode = "numeric";
    input.step = String(options.step);
    if (options.placeholder) input.placeholder = options.placeholder;
    input.value = value === null ? "" : String(value);
    input.addEventListener("input", () => onChange(input.value === "" ? null : Number(input.value)));
    wrapper.append(create("span", "choice-label", label), input);
    return wrapper;
  }

  function formCard(): HTMLElement {
    const refreshers: (() => void)[] = [];
    const redraw = () => refreshers.forEach((refresh) => refresh());
    const section = card(editingId ? t("Edit game") : t("Log a game"));

    const dateField = create("label", "journal-field");
    const dateInput = create("input");
    dateInput.type = "date";
    dateInput.value = draft.date;
    dateInput.max = today();
    dateInput.addEventListener("input", () => (draft.date = dateInput.value));
    dateField.append(create("span", "choice-label", t("Date")), dateInput);
    section.append(dateField);

    refreshers.push(
      buildSegmented<GameSource>(
        section,
        t("Where"),
        (Object.keys(SOURCE_LABELS) as GameSource[]).map((source) => ({ value: source, label: t(SOURCE_LABELS[source]) })),
        () => draft.source,
        (value) => {
          draft.source = value;
          if (value !== "club") draft.clubGame = null;
        },
        render,
      ),
      buildSegmented<Wind>(
        section,
        t("Starting seat (East is the first dealer)"),
        WINDS.map((wind) => ({ value: wind, label: WIND_NAMES[wind] })),
        () => draft.seat,
        (value) => (draft.seat = value),
        redraw,
        true,
      ),
      buildSegmented<"1" | "2" | "3" | "4">(
        section,
        t("Final place"),
        PLACE_NAMES.map((name, index) => ({ value: String(index + 1) as "1" | "2" | "3" | "4", label: t(name) })),
        () => String(draft.place) as "1" | "2" | "3" | "4",
        (value) => (draft.place = Number(value) as LoggedGame["place"]),
        redraw,
        true,
      ),
    );
    if (draft.source === "club") {
      section.append(clubSyncBlock());
    }
    section.append(
      numberInput(t("Final score"), draft.score, (value) => (draft.score = value ?? NaN), { step: 100, placeholder: t("e.g. {example}", { example: 32400 }) }),
    );

    const riichiHeading = create("h3", "", t("Riichi: how did each one end?"));
    const riichiTotalNote = create("p", "stat-note");
    const riichiCounters = create("div", "counters");
    section.append(riichiHeading, create("p", "hint", t("Count each riichi you declared under how that hand ended.")), riichiCounters, riichiTotalNote);
    const riichiRows: [string, keyof LoggedGame["riichi"]][] = [
      [t("I won the hand"), "won"],
      [t("I dealt in"), "dealtIn"],
      [t("Exhaustive draw"), "draw"],
      [t("Someone else won"), "otherWon"],
    ];
    for (const [label, field] of riichiRows) {
      refreshers.push(
        buildCounter(riichiCounters, { label, max: 20, get: () => draft.riichi[field], set: (value) => (draft.riichi[field] = value) }, redraw),
      );
    }
    refreshers.push(() => (riichiTotalNote.textContent = t("{count} riichi in total.", { count: riichiTotal(draft) })));

    const handCounters = create("div", "counters");
    section.append(create("h3", "", t("Wins, deal-ins, and calls")), create("p", "hint", t("Count every hand, with or without riichi.")), handCounters);
    const handRows: [string, "ronWins" | "tsumoWins" | "dealIns" | "handsWithCalls"][] = [
      [t("Wins by ron"), "ronWins"],
      [t("Wins by tsumo"), "tsumoWins"],
      [t("Times I dealt in"), "dealIns"],
      [t("Hands where I called (chi/pon/kan)"), "handsWithCalls"],
    ];
    for (const [label, field] of handRows) {
      refreshers.push(buildCounter(handCounters, { label, max: 20, get: () => draft[field], set: (value) => (draft[field] = value) }, redraw));
    }
    section.append(
      numberInput(t("Hands played (optional)"), draft.hands, (value) => (draft.hands = value), { step: 1, placeholder: t("Leave empty if you didn't count") }),
    );

    const notesField = create("label", "journal-field");
    const notes = create("textarea");
    notes.rows = 3;
    notes.maxLength = 1000;
    notes.placeholder = t("Anything to remember: a big hand, a mistake, who was at the table…");
    notes.value = draft.notes;
    notes.addEventListener("input", () => (draft.notes = notes.value));
    notesField.append(create("span", "choice-label", t("Notes (optional)")), notes);
    section.append(notesField);

    const message = create("div", formMessage?.isError ? "status status-error" : "status");
    message.setAttribute("aria-live", "polite");
    if (formMessage) {
      const lines = formMessage.text.split("\n");
      if (lines.length === 1) {
        message.append(lines[0]);
      } else {
        const list = create("ul");
        list.append(...lines.map((line) => create("li", "", line)));
        message.append(list);
      }
    }
    const buttons = create("div", "journal-buttons");
    const save = create("button", "journal-save", editingId ? t("Save changes") : t("Save game"));
    save.type = "button";
    save.addEventListener("click", saveDraft);
    buttons.append(save);
    if (editingId) {
      const cancel = create("button", "", t("Cancel"));
      cancel.type = "button";
      cancel.addEventListener("click", () => {
        editingId = null;
        draft = blankGame();
        formMessage = null;
        render();
      });
      buttons.append(cancel);
    }
    section.append(message, buttons);
    redraw();
    return section;
  }

  function saveDraft(): void {
    const problems = validateGame(draft);
    if (problems.length > 0) {
      formMessage = { text: problems.join("\n"), isError: true };
      render();
      return;
    }
    // A club game entered by hand links itself if exactly one official result has the same date, place, and score.
    const autoMatch =
      draft.source === "club" && !draft.clubGame && clubSync.status === "ok"
        ? findClubMatch(
            clubSync.games.filter((game) => !linkedKeys(editingId).has(game.key)),
            draft.date,
            draft.place,
            draft.score,
          )
        : null;
    const saved: LoggedGame = {
      ...draft,
      riichi: { ...draft.riichi },
      notes: draft.notes.trim(),
      clubGame: draft.source === "club" ? (draft.clubGame ?? autoMatch) : null,
    };
    games = sortGames(editingId ? games.map((game) => (game.id === editingId ? saved : game)) : [...games, saved]);
    const wasEditing = editingId !== null;
    editingId = null;
    draft = blankGame();
    const linkNote = autoMatch ? ` ${t("Linked to the matching club result.")}` : "";
    formMessage = { text: (wasEditing ? t("Changes saved ✓") : t("Game saved ✓ ({count} logged)", { count: games.length })) + linkNote, isError: false };
    persist();
    render();
  }

  // ---- Stats ----

  function statsCard(): HTMLElement {
    if (games.length === 0) {
      return card(t("My stats"), create("p", "hint", t("No games logged yet. Log your first game above and your stats will appear here.")));
    }
    const stats = journalStats(games);
    const share = (part: number) => (stats.riichi.total === 0 ? "—" : percent(part / stats.riichi.total));
    const clubGames = games.filter((game) => game.source === "club");
    const linkedCount = clubGames.filter((game) => game.clubGame).length;
    const parts: HTMLElement[] = [
      tiles(
        tile(t("Games logged"), String(stats.games), clubGames.length > 0 ? t("{linked} of {total} club games linked to club results", { linked: linkedCount, total: clubGames.length }) : ""),
        tile(t("Average placement"), stats.averagePlacement.toFixed(2)),
        tile(t("Average final score"), thousands(stats.averageScore)),
      ),
      create("h3", "", t("Riichi")),
      tiles(tile(t("Riichi per game"), oneDecimal(stats.riichi.perGame), t("{count} in total", { count: stats.riichi.total }))),
      table(
        [t("How it ended"), t("Times"), t("Share")],
        [
          [t("I won the hand"), String(stats.riichi.won), share(stats.riichi.won)],
          [t("I dealt in"), String(stats.riichi.dealtIn), share(stats.riichi.dealtIn)],
          [t("Exhaustive draw"), String(stats.riichi.draw), share(stats.riichi.draw)],
          [t("Someone else won"), String(stats.riichi.otherWon), share(stats.riichi.otherWon)],
        ],
      ),
      create("h3", "", t("Wins and deal-ins")),
      tiles(
        tile(t("Wins per game"), oneDecimal(stats.wins.perGame), t("{ron} ron · {tsumo} tsumo", { ron: stats.wins.ron, tsumo: stats.wins.tsumo })),
        tile(t("Deal-ins per game"), oneDecimal(stats.dealIns.perGame), t("{count} in total", { count: stats.dealIns.total })),
      ),
    ];
    if (stats.perHand) {
      parts.push(
        create("p", "hint", t("Per hand, from the {games} game(s) where you counted hands ({hands} hands):", { games: stats.perHand.games, hands: stats.perHand.hands })),
        tiles(
          tile(t("Win rate"), percent(stats.perHand.winRate), t("of hands")),
          tile(t("Deal-in rate"), percent(stats.perHand.dealInRate), t("of hands")),
          tile(t("Riichi rate"), percent(stats.perHand.riichiRate), t("of hands")),
        ),
      );
    } else {
      parts.push(create("p", "hint", t("Fill in “Hands played” when you can to also see win and deal-in rates per hand.")));
    }
    parts.push(averageProgressionSection());
    parts.push(
      create("h3", "", t("By starting seat")),
      table(
        [t("Seat"), t("Games"), t("Avg place")],
        stats.bySeat.map((seat) => [WIND_NAMES[seat.seat], String(seat.games), seat.averagePlacement === null ? "—" : seat.averagePlacement.toFixed(2)]),
      ),
    );
    return card(t("My stats"), ...parts);
  }

  /** Where your points come from and go, hand by hand, from live-tracked games. */
  function handByHandCard(): HTMLElement {
    const stats = handStats(games);
    if (!stats) {
      return card(t("Hand by hand"), create("p", "hint", t("Track a game with Live game and save it to see how you win and lose points, hand by hand.")));
    }
    const perHand = (total: number) => signedThousands(total / Math.max(1, stats.hands));
    const parts: HTMLElement[] = [
      create("p", "hint", t("From {hands} hands in your {games} live-tracked game(s). Games logged by hand don't have hand details.", { hands: stats.hands, games: stats.games })),
      create("h3", "", t("Where your points come from")),
      table(
        [t("How the hand ended"), t("Total"), t("Per hand")],
        [
          [t("Your wins"), signedThousands(stats.points.wins), perHand(stats.points.wins)],
          [t("Your deal-ins"), signedThousands(stats.points.dealIns), perHand(stats.points.dealIns)],
          [t("Someone else's tsumo"), signedThousands(stats.points.othersTsumo), perHand(stats.points.othersTsumo)],
          [t("Someone else's ron (your riichi sticks)"), signedThousands(stats.points.othersRon), perHand(stats.points.othersRon)],
          [t("Draws (tenpai payments)"), signedThousands(stats.points.draws), perHand(stats.points.draws)],
          ...(stats.points.chonbo !== 0 ? [[t("Chonbo"), signedThousands(stats.points.chonbo), perHand(stats.points.chonbo)]] : []),
        ],
      ),
      tiles(
        tile(t("Average win"), stats.averageWin === null ? "—" : signedThousands(stats.averageWin), t("{count} win(s)", { count: stats.wins })),
        tile(t("Average deal-in"), stats.averageDealIn === null ? "—" : signedThousands(-stats.averageDealIn), t("{count} deal-in(s)", { count: stats.dealIns })),
      ),
    ];
    if (stats.averageWin && stats.averageDealIn) {
      parts.push(create("p", "stat-note", t("One deal-in costs about {ratio} of your average wins.", { ratio: (stats.averageDealIn / stats.averageWin).toFixed(1) })));
    }
    const sideRow = (label: string, side: typeof stats.asDealer) => [
      label,
      String(side.hands),
      side.hands === 0 ? "—" : percent(side.wins / side.hands),
      side.hands === 0 ? "—" : percent(side.dealIns / side.hands),
      side.hands === 0 ? "—" : signedThousands(side.averageChange),
    ];
    parts.push(
      create("h3", "", t("As dealer and as non-dealer")),
      table([t("Seat"), t("Hands"), t("Win rate"), t("Deal-in rate"), t("Per hand")], [sideRow(t("Dealer"), stats.asDealer), sideRow(t("Non-dealer"), stats.asNonDealer)]),
      create("h3", "", t("What cost your 4th places")),
    );
    if (stats.fourths.length === 0) {
      parts.push(create("p", "hint", t("No 4th places in your tracked games.")));
    } else {
      parts.push(
        create("p", "hint", t("The hand you lost the most in, for each 4th place. {big} of {count} were a deal-in of {mangan} or more.", { big: stats.bigDealInFourths, count: stats.fourths.length, mangan: thousands(MANGAN_LOSS) })),
      );
      const list = create("ul", "fourth-losses");
      list.append(...stats.fourths.map((loss) => create("li", "", fourthLossText(loss))));
      parts.push(list);
    }
    if (stats.unread > 0) parts.push(create("p", "stat-note", t("{count} older hand(s) couldn't be read and are left out.", { count: stats.unread })));
    return card(t("Hand by hand"), ...parts);
  }

  function fourthLossText(loss: FourthPlaceLoss): string {
    const values = { date: formatDate(loss.date), round: loss.round, name: loss.against ?? "", loss: thousands(loss.loss) };
    if (loss.kind === "deal-in") return t("{date}, {round}: dealt into {name}, −{loss}", values);
    if (loss.kind === "tsumo") return t("{date}, {round}: {name}'s tsumo, −{loss}", values);
    if (loss.kind === "ron") return t("{date}, {round}: someone else's ron took your riichi stick, −{loss}", values);
    if (loss.kind === "chonbo") return t("{date}, {round}: chonbo, −{loss}", values);
    return t("{date}, {round}: noten payments at a draw, −{loss}", values);
  }

  /** Average score through a game (you, your opponents, and optionally one player), from live-tracked games. */
  function averageProgressionSection(): HTMLElement {
    const section = create("div", "average-progression");
    section.append(create("h3", "", t("Average score through a game")));
    if (compareWith && !liveOpponents(games).some((opponent) => opponent.name === compareWith)) compareWith = null;
    const points = averageProgression(games, compareWith);
    if (points.length < 2) {
      section.append(create("p", "hint", t("Save games from the live tracker (My games → Live game) to see how your score usually moves hand by hand.")));
      return section;
    }
    const trackedGames = games.filter((game) => game.live && game.live.hands.length > 0).length;
    const compareGames = compareWith ? liveOpponents(games).find((opponent) => opponent.name === compareWith)?.games ?? 0 : 0;
    section.append(
      create(
        "p",
        "hint",
        compareWith
          ? t("From your {count} game(s) saved from the live tracker ({name}: the {theirs} game(s) they played). Games have different numbers of hands, so each one is measured from its start to its end.", {
              count: trackedGames,
              name: compareWith,
              theirs: compareGames,
            })
          : t("From your {count} game(s) saved from the live tracker. Games have different numbers of hands, so each one is measured from its start to its end.", { count: trackedGames }),
      ),
    );

    const opponents = liveOpponents(games);
    const select = create("select", "average-compare");
    select.append(new Option(t("Nobody"), ""), ...opponents.map((opponent) => new Option(t("{name} ({count} game(s))", { name: opponent.name, count: opponent.games }), opponent.name)));
    select.value = compareWith ?? "";
    select.addEventListener("change", () => {
      compareWith = select.value || null;
      render();
    });
    const label = create("label", "journal-field");
    label.append(create("span", "choice-label", t("Compare with")), select);
    section.append(label);

    const series: DatedSeries[] = [
      {
        name: t("Opponents (average)"),
        colorClass: "series-1",
        points: points.map((point) => ({ x: point.progress, y: point.opponents, tooltip: thousands(point.opponents) })),
      },
    ];
    if (compareWith) {
      series.push({
        name: compareWith,
        colorClass: "series-2",
        points: points.map((point) => ({ x: point.progress, y: point.compare!, tooltip: thousands(point.compare!) })),
      });
    }
    // You last, so your line is drawn on top.
    series.push({
      name: t("You"),
      colorClass: "series-ink",
      points: points.map((point) => ({ x: point.progress, y: point.me, tooltip: thousands(point.me) })),
    });
    const values = series.flatMap((entry) => entry.points.map((point) => point.y));
    section.append(
      datedLineChart({
        series,
        formatDate: (progress) => (progress <= 0.001 ? t("Start") : progress >= 0.999 ? t("End") : t("{percent}% through the game", { percent: Math.round(progress * 100) })),
        domain: [Math.min(...values), Math.max(...values)],
        reference: STARTING_SCORE,
        ariaLabel: t("Average score through a game: you finish with {points} on average", { points: thousands(points[points.length - 1].me) }),
      }),
    );
    return section;
  }

  // ---- List ----

  const signedPoints = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(1)}`;

  /** Everything recorded about one game: all fields, the full notes, the club result, and any live-tracker history. */
  function gameDetails(game: LoggedGame): HTMLElement {
    const panel = create("div", "game-details");
    const wins = game.ronWins + game.tsumoWins;
    const facts: [string, string][] = [
      [t("Date"), formatDate(game.date)],
      [t("Where"), t(SOURCE_LABELS[game.source])],
      [t("Starting seat"), WIND_NAMES[game.seat]],
      [t("Place"), t(PLACE_NAMES[game.place - 1])],
      [t("Final score"), thousands(game.score)],
      [t("Club points"), signedPoints(clubPoints(game))],
      [
        t("Riichi"),
        t("{total}: {won} won, {dealtIn} dealt in, {draw} draw, {otherWon} someone else won", {
          total: riichiTotal(game),
          won: game.riichi.won,
          dealtIn: game.riichi.dealtIn,
          draw: game.riichi.draw,
          otherWon: game.riichi.otherWon,
        }),
      ],
      [t("Wins"), t("{total}: {ron} ron, {tsumo} tsumo", { total: wins, ron: game.ronWins, tsumo: game.tsumoWins })],
      [t("Deal-ins"), String(game.dealIns)],
      [t("Hands played"), game.hands === null ? t("Not counted") : String(game.hands)],
    ];
    if (game.hands) {
      facts.push([t("Per hand"), t("won {won}, dealt in {dealtIn}", { won: percent(wins / game.hands), dealtIn: percent(game.dealIns / game.hands) })]);
    }
    const list = create("dl", "game-details-list");
    for (const [label, value] of facts) list.append(create("dt", "", label), create("dd", "", value));
    panel.append(list);
    if (game.notes) panel.append(create("h4", "", t("Notes")), create("p", "game-details-notes", game.notes));

    if (game.live) {
      const seatIndex = WINDS.indexOf(game.seat);
      const order = game.live.players.map((_, seat) => seat).sort((first, second) => game.live!.scores[second] - game.live!.scores[first]);
      panel.append(
        create("h4", "", t("Final table (live tracker)")),
        table(
          [t("Place"), t("Player"), t("Score"), t("Points")],
          order.map((seat, index) => [
            t(PLACE_NAMES[index]),
            game.live!.players[seat] + (seat === seatIndex ? ` (${t("you")})` : ""),
            thousands(game.live!.scores[seat]),
            signedPoints(game.live!.points[seat]),
          ]),
        ),
      );
      panel.append(
        create("h4", "", t("Score progression")),
        game.live.hands.length > 0
          ? progressionChart(game.live.players, progressionPoints(game.live.hands), seatIndex)
          : create("p", "hint", t("No hands were recorded in this game.")),
      );
      panel.append(discordSharePanel(game.live.players, game.live.scores));
      if (game.live.hands.length > 0) {
        const hands = create("ol", "game-details-hands");
        for (const hand of game.live.hands) {
          const changes = hand.changes
            .map((change, seat) => (change === 0 ? "" : `${game.live!.players[seat]} ${change > 0 ? "+" : "−"}${thousands(Math.abs(change))}`))
            .filter(Boolean)
            .join(" · ");
          const item = create("li");
          item.append(
            create("strong", "", hand.honba > 0 ? t("{round} · {count} honba", { round: hand.round, count: hand.honba }) : hand.round),
            ` ${hand.summary}`,
            create("span", "game-details-changes", changes),
          );
          hands.append(item);
        }
        panel.append(create("h4", "", t("Hands ({count})", { count: game.live.hands.length })), hands);
      }
    } else if (!game.clubGame) {
      panel.append(
        create("p", "hint", t("No score progression for this game: it was logged by hand. Games saved from the live tracker keep the whole table, every hand, and the score chart.")),
      );
    }

    if (game.clubGame) {
      const link = game.clubGame;
      const rows = [{ name: t("You"), score: link.score }, ...link.others].sort((first, second) => second.score - first.score);
      panel.append(
        create("h4", "", t("Club result")),
        table([t("Place"), t("Player"), t("Score")], rows.map((row, index) => [t(PLACE_NAMES[index]), row.name, thousands(row.score)])),
      );
    }
    return panel;
  }

  function gamesCard(): HTMLElement {
    if (games.length === 0) {
      const unreadable = unreadableGameCount();
      return card(
        t("Logged games"),
        create("p", "hint", unreadable > 0 ? t("Nothing readable yet; {count} saved entry(ies) couldn't be read but are kept safe.", { count: unreadable }) : t("Nothing yet.")),
      );
    }
    const list = create("ol", "game-list");
    for (const game of games) {
      const item = create("li", "game-row");
      const top = create("div", "game-row-top");
      top.append(
        create("span", `place-badge place-${game.place}`, String(game.place)),
        create("span", "game-row-date", formatDate(game.date)),
        create("span", "game-row-score", thousands(game.score)),
        create("span", "stat-note", `${t(SOURCE_LABELS[game.source])} · ${t("{wind} seat", { wind: WIND_NAMES[game.seat] })}`),
      );
      const summary = create(
        "div",
        "game-row-table",
        t("Riichi {riichi} (won {won}) · Wins {wins} · Deal-ins {dealIns}", { riichi: riichiTotal(game), won: game.riichi.won, wins: game.ronWins + game.tsumoWins, dealIns: game.dealIns }) +
          (game.notes ? ` · “${game.notes}”` : ""),
      );
      const table = game.clubGame
        ? create("div", "game-row-table", t("Club result ✓ with {others}", { others: game.clubGame.others.map((other) => `${other.name} ${thousands(other.score)}`).join(" · ") }))
        : null;
      const actions = create("div", "journal-row-actions");
      const edit = create("button", "", t("Edit"));
      edit.type = "button";
      edit.addEventListener("click", () => {
        editingId = game.id;
        draft = { ...game, riichi: { ...game.riichi } };
        formMessage = null;
        render();
        container.scrollIntoView({ block: "start" });
      });
      // Deleting asks on the page: some browsers silently block pop-up confirmations.
      if (confirmingDeleteId === game.id) {
        const yes = create("button", "journal-delete-confirm", t("Yes, delete"));
        yes.type = "button";
        yes.addEventListener("click", () => {
          games = games.filter((other) => other.id !== game.id);
          if (editingId === game.id) {
            editingId = null;
            draft = blankGame();
          }
          confirmingDeleteId = null;
          formMessage = { text: t("Deleted the game from {date}.", { date: formatDate(game.date) }), isError: false };
          persist();
          render();
        });
        const keep = create("button", "", t("Keep it"));
        keep.type = "button";
        keep.addEventListener("click", () => {
          confirmingDeleteId = null;
          render();
        });
        actions.append(create("span", "status-error", t("Delete this game?")), yes, keep);
      } else {
        const remove = create("button", "", t("Delete"));
        remove.type = "button";
        remove.addEventListener("click", () => {
          confirmingDeleteId = game.id;
          render();
        });
        const open = expandedIds.has(game.id);
        const details = create("button", open ? "journal-details-open" : "", open ? t("Hide details") : t("Details"));
        details.type = "button";
        details.setAttribute("aria-expanded", String(open));
        details.addEventListener("click", () => {
          if (open) expandedIds.delete(game.id);
          else expandedIds.add(game.id);
          render();
        });
        actions.append(details, edit, remove);
      }
      item.append(top, ...(table ? [table] : []), summary, actions);
      if (expandedIds.has(game.id)) item.append(gameDetails(game));
      list.append(item);
    }
    const unreadable = unreadableGameCount();
    const warning = unreadable > 0
      ? [create("p", "status status-warning", t("{count} saved game(s) couldn't be read by this version of the app. They're kept safe, not deleted.", { count: unreadable }))]
      : [];
    return card(t("Logged games ({count})", { count: games.length }), ...warning, create("p", "hint", t("Tap Details to see everything about a game.")), list);
  }

  // ---- Backup ----

  function backupCard(): HTMLElement {
    const exportButton = create("button", "", t("Export backup file"));
    exportButton.type = "button";
    exportButton.disabled = games.length === 0;
    exportButton.addEventListener("click", () => {
      saveFile(new Blob([backupText(games)], { type: "application/json" }), `riichi-my-games-${today()}.json`);
      backupMessage = t("Exported {count} game(s).", { count: games.length });
      render();
    });
    const importLabel = create("label", "journal-import");
    const importInput = create("input");
    importInput.type = "file";
    importInput.accept = "application/json,.json";
    importInput.addEventListener("change", async () => {
      const file = importInput.files?.[0];
      if (!file) return;
      const result = parseBackup(await file.text());
      if ("error" in result) {
        backupMessage = result.error;
      } else {
        const merged = mergeLoggedGames(games, result.games);
        games = merged.games;
        persist();
        backupMessage = [
          t("Imported {count} new game(s).", { count: merged.added }),
          result.games.length > merged.added ? t("{count} were already here.", { count: result.games.length - merged.added }) : "",
          result.skipped > 0 ? t("Skipped {count} that couldn't be read.", { count: result.skipped }) : "",
        ]
          .filter(Boolean)
          .join(" ");
      }
      render();
    });
    importLabel.append(create("span", "", t("Import backup file")), importInput);
    const buttons = create("div", "journal-buttons");
    buttons.append(exportButton, importLabel);
    const message = create("p", "status", backupMessage);
    message.setAttribute("aria-live", "polite");
    return card(
      t("Backup"),
      create("p", "hint", t("Games are saved only in this browser. Export a backup file now and then, or to move your games to another device (then import it there).")),
      buttons,
      message,
    );
  }

  function render(): void {
    ensureClubGames();
    content.replaceChildren(formCard(), statsCard(), handByHandCard(), gamesCard(), backupCard());
  }

  render();
  return () => {
    shown = true;
    games = loadGames();
    render();
  };
}
