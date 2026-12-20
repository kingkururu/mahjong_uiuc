/** The "Club" tab: statistics from the UIUC Riichi club's ranked games. */
import { dateLocale, t } from "../i18n";
import { buildSegmented, card, create, formatDate, statTile, table, tiles } from "../ui";
import {
  applyAccountLinks,
  linkAccounts,
  linkedAccounts,
  linkProblem,
  unlinkAccount,
} from "./accountLinks";
import { seatKey, type ClubPlayer, type ClubSemester } from "./clubData";
import { CLUB_RULE_SECTIONS, CLUB_RULES_ORIGINAL } from "./clubRules";
import { columnChart, datedLineChart, histogramChart, lineChart, pieChart, scatterChart, type DatedSeries } from "./charts";
import { playStyle, START_RATING, type PlayStyle, type Versus } from "./ratings";
import { rivalry, type WithWithout } from "./rivalry";
import {
  findMetric,
  headToHead,
  histogram,
  shareBetterThan,
  isBetter,
  METRICS,
  playerRows,
  type Metric,
  type MetricFormat,
  type PlayerRow,
} from "./clubComparison";
import {
  BIG_WIN_SCORE,
  CLOSE_FINISH,
  leaderboards,
  median,
  opponentRecords,
  playerStats,
  RECENT_GAMES,
  standardDeviation,
  topPairs,
  gamesPerWeek,
  type PlayerGame,
  type PlayerStats,
} from "./clubStats";
import { ALL_SEMESTERS } from "./combineSemesters";
import { availableSemesters, loadSemester } from "./loadClubData";
import { MIN_GAMES_TOGETHER, opponentAdvice, type OpponentNote } from "./opponentAdvice";
import { placementBars } from "./placementBars";
import { playerGlance } from "./playerGlance";
import { playerAdvice, type AdviceItem, type LuckVerdict } from "./playerAdvice";
import { playerInsights, type InsightKind } from "./playerInsights";
import { LINKED_ACCOUNTS_KEY, MY_PLAYER_KEY, readAccountGroups, readStorage, writeStorage } from "./clubPreferences";
import { playerPicker, type PickerPlayer } from "./playerPicker";
import { downloadPdf, pdfFileName } from "./pdfExport";
import {
  allResults,
  analyzePlayer,
  periodHighlights,
  periodsWithGames,
  topResults,
  type GameResult,
  type PeriodKind,
  type PlayerPeriod,
  type RecordMeasure,
} from "./records";
import { statGuideCard } from "./statGuide";
import {
  changeLuck,
  defaultPeriodSize,
  firstAndRecent,
  gamesInMonth,
  LOWER_IS_BETTER_STATS,
  MIN_PERIOD_GAMES,
  monthsPlayed,
  statChanges,
  summarizePeriod,
  type PeriodSummary,
  type StatChange,
} from "./selfComparison";

type ClubView = "overview" | "leaderboards" | "players" | "distributions" | "compare" | "records" | "highlights" | "rules";

const BACK_LABELS: Record<ClubView, string> = {
  overview: t("← Club overview"),
  leaderboards: t("← Leaderboards"),
  players: t("← All players"),
  distributions: t("← Distributions"),
  compare: t("← Compare"),
  records: t("← Records"),
  highlights: t("← Highlights"),
  rules: t("← Club overview"),
};
/** Columns in the All players table. */
const TABLE_METRIC_IDS = [
  "games",
  "rating",
  "upset-rate",
  "opponent-rating",
  "average-placement",
  "points",
  "points-per-game",
  "first-rate",
  "second-rate",
  "third-rate",
  "fourth-rate",
  "average-score",
  "bust-rate",
  "recent-form",
  "spread",
];
const SHARED_GAMES_SHOWN = 10;
const HISTORY_PAGE = 20;
const RECORDS_SHOWN = 10;
/** Games needed in a week / month to be considered for "best average placement". */
const HIGHLIGHT_MIN_GAMES: Record<PeriodKind, number> = { week: 3, month: 5 };
/** Stats shown in the Distributions view. */
const DISTRIBUTION_METRIC_IDS = [
  "rating",
  "upset-rate",
  "average-placement",
  "points-per-game",
  "first-rate",
  "top-two-rate",
  "fourth-rate",
  "average-score",
  "bust-rate",
  "spread",
  "recent-form",
];
/** Club-wide final scores are grouped in ranges this wide. */
const SCORE_BIN_WIDTH = 5000;
/** Most players compared at once: more lines than this can't be told apart reliably by color. */
const MAX_COMPARED = 3;
const SERIES_CLASSES = ["series-1", "series-2", "series-3"] as const;

const OPPONENTS_SHOWN = 10;
const LEADERBOARD_SIZE = 10;
const MIN_GAMES_OPTIONS = [1, 5, 10, 20, 30];
const DEFAULT_MIN_GAMES = 10;
const PLACE_NAMES = ["1st", "2nd", "3rd", "4th"];

const percent = (share: number) => `${(share * 100).toFixed(1)}%`;
const signed = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(1)}`;
const placeText = (value: number) => value.toFixed(2);
const thousands = (value: number) => Math.round(value).toLocaleString("en-US");

/** "fa26", or "all semesters" for combined data, for use in sentences. */
function periodName(data: ClubSemester): string {
  return data.semester === ALL_SEMESTERS ? t("all semesters") : data.semester;
}

/** An icon for each kind of note, so strengths and weaknesses stand out before reading. */
const INSIGHT_ICONS: Record<InsightKind, string> = { overall: "★", strength: "▲", weakness: "▼", observation: "●" };

/** Short luck tags for the compact Advice rows. */
const LUCK_TAGS: Record<LuckVerdict, string> = {
  "likely-real": t("Real"),
  "might-be-real": t("Maybe"),
  "could-be-luck": t("Luck?"),
};

const LUCK_LABELS: Record<LuckVerdict, string> = {
  "likely-real": t("Likely real"),
  "might-be-real": t("Might be real"),
  "could-be-luck": t("Could be luck"),
};

const INSIGHT_LABELS: Record<InsightKind, string> = {
  overall: t("Overall"),
  strength: t("Strength"),
  weakness: t("To work on"),
  observation: t("Noticed"),
};

/** A short list explaining what each column of a table means. */
function columnGuide(entries: [column: string, meaning: string][]): HTMLElement {
  const list = create("dl", "column-guide");
  for (const [column, meaning] of entries) {
    list.append(create("dt", "", column), create("dd", "", meaning));
  }
  return list;
}

function describeGame(game: PlayerGame): string {
  return t("{date}: {place} with {score} ({points})", { date: formatDate(game.date), place: t(PLACE_NAMES[game.place - 1]), score: thousands(game.score), points: signed(game.points) });
}

/** What the site search needs from Club stats: the players it can find, and opening one. */
export interface ClubSearchHooks {
  players: () => { id: string; name: string }[];
  openPlayer: (id: string) => void;
}

export function initClubTab(container: HTMLElement): ClubSearchHooks {
  const semesters = availableSemesters();
  /** The semester as imported, before accounts are combined. */
  let importedData: ClubSemester | null = null;
  /** The semester with linked accounts combined; everything on screen uses this. */
  let data: ClubSemester | null = null;
  let accountGroups = readAccountGroups();
  let selectedPlayerId: string | null = readStorage(MY_PLAYER_KEY);
  let showAllOpponents = false;
  let view: ClubView = "overview";
  let minGames = DEFAULT_MIN_GAMES;
  /** The play-style map's own minimum games; null follows minGames. */
  let styleMinGames: number | null = null;
  let compareKeys: string[] = [];
  let tableSort = { metricId: "average-placement", descending: false };
  let tableSearch = "";
  let showAllSharedGames = false;
  let distributionMetricId = "all";
  /** Placement selected on the pie charts (0 = 1st), or null. */
  let selectedPlace: number | null = null;
  /** Game history filter (1–4, or null for all) and how many games are shown. */
  let historyPlace: number | null = null;
  let historyShown = HISTORY_PAGE;
  let periodKind: PeriodKind = "week";
  let selectedPeriod: string | null = null;
  /** Player marked on the distribution charts; null means "me". */
  let distributionPlayerId: string | null = null;

  const controls = create("section", "card club-controls");
  const content = create("div", "club-content");
  container.append(controls, content);

  if (semesters.length === 0) {
    controls.append(
      create("h2", "", t("Club stats")),
      create("p", "", t("No club data has been imported on this computer yet.")),
      create(
        "p",
        "hint",
        t("Run “npm run import-club” in the project folder to download the UIUC Riichi club's ranked games, then reload this page. Club data stays on this computer and isn't part of the public site."),
      ),
    );
    // No players to search for without club data.
    return { players: () => [], openPlayer: () => {} };
  }

  // ---- Controls: semester and player ----
  const semesterSelect = create("select");
  semesterSelect.setAttribute("aria-label", t("Semester"));
  for (const semester of semesters) {
    const option = create("option", "", semester);
    option.value = semester;
    semesterSelect.append(option);
  }
  if (semesters.length > 1) {
    const all = create("option", "", t("All semesters ({first}–{last})", { first: semesters.at(-1)!, last: semesters[0] }));
    all.value = ALL_SEMESTERS;
    semesterSelect.append(all);
  }
  const searchSlot = create("div", "search-slot");
  const importedNote = create("p", "hint");
  const controlRow = create("div", "club-control-row");
  controlRow.append(semesterSelect, searchSlot);
  const viewButtons = create("div", "target-buttons club-views");
  viewButtons.setAttribute("role", "group");
  viewButtons.setAttribute("aria-label", t("Club view"));
  const viewChoices: [ClubView, string][] = [
    ["overview", t("Overview")],
    ["leaderboards", t("Leaderboards")],
    ["players", t("All players")],
    ["distributions", t("Distributions")],
    ["compare", t("Compare")],
    ["records", t("Records")],
    ["highlights", t("Highlights")],
    ["rules", t("Club rules")],
  ];
  for (const [value, label] of viewChoices) {
    const button = create("button", "target-button", label);
    button.type = "button";
    button.dataset.view = value;
    button.addEventListener("click", () => {
      view = value;
      showPlayer(null);
    });
    viewButtons.append(button);
  }
  const saveButton = create("button", "save-pdf", t("Download PDF"));
  saveButton.type = "button";
  saveButton.title = t("Saves this page as a PDF file.");
  saveButton.addEventListener("click", () => void savePdf());
  const noteRow = create("div", "club-note-row");
  noteRow.append(importedNote, saveButton);
  controls.append(controlRow, viewButtons, noteRow);

  /** The id that stands for this account once linked accounts are combined. */
  function representativeId(id: string | null): string | null {
    if (!id || !data) return id;
    const group = [id, ...linkedAccounts(accountGroups, id)];
    return group.find((member) => data!.players.some((player) => player.id === member)) ?? id;
  }

  function findPlayer(id: string | null): ClubPlayer | undefined {
    const representative = representativeId(id);
    return data?.players.find((player) => player.id === representative);
  }

  function showPlayer(id: string | null): void {
    selectedPlayerId = representativeId(id);
    showAllOpponents = false;
    selectedPlace = null;
    historyPlace = null;
    historyShown = HISTORY_PAGE;
    render();
    container.scrollIntoView({ block: "start" });
  }

  function playerLink(id: string, name: string): HTMLElement {
    const link = create("button", "link-button", name);
    link.type = "button";
    link.addEventListener("click", () => showPlayer(id));
    return link;
  }

  /** What's on screen, for the PDF's title and file name. */
  function currentSubject(): string {
    const player = findPlayer(selectedPlayerId);
    if (player) return player.name;
    if (view === "compare") {
      return compareKeys.map((key) => findPlayer(key)?.name).filter(Boolean).join(" vs ") || t("Compare");
    }
    const labels: Record<ClubView, string> = {
      overview: t("Club overview"),
      leaderboards: t("Leaderboards"),
      players: t("All players"),
      distributions: t("Distributions"),
      compare: t("Compare"),
      records: t("Records"),
      highlights: t("Highlights"),
      rules: t("Club rules"),
    };
    return labels[view];
  }

  async function savePdf(): Promise<void> {
    if (!data) return;
    const subject = currentSubject();
    saveButton.disabled = true;
    saveButton.textContent = t("Making PDF…");
    try {
      await downloadPdf(
        content,
        [`UIUC Riichi Companion: ${subject}`, `${periodName(data)} · ${importedNote.textContent ?? ""}`],
        pdfFileName(subject),
      );
      saveButton.textContent = t("PDF downloaded ✓");
    } catch (error) {
      saveButton.textContent = t("Couldn't make the PDF. Try again");
      console.error(error);
    } finally {
      // The export adjusted the page for capturing; draw it fresh.
      render();
      setTimeout(() => {
        saveButton.disabled = false;
        saveButton.textContent = t("Download PDF");
      }, 2500);
    }
  }

  /** Everyone who can be picked, for the player pickers. */
  function pickerPlayers(): PickerPlayer[] {
    return data!.players.map((player) => ({ id: player.id, name: player.name, games: player.gamesPlayed }));
  }

  /** The main "Search for a player" box, rebuilt so it always has the current names. */
  function renderSearch(): void {
    searchSlot.replaceChildren(
      playerPicker({
        players: pickerPlayers(),
        label: t("Search for a player"),
        placeholder: t("Search for a player"),
        initialText: findPlayer(selectedPlayerId)?.name,
        onSelect: (player) => showPlayer(player.id),
      }),
    );
  }

  /** Recombines accounts after links change, keeping the same player on screen. */
  function applyLinks(): void {
    writeStorage(LINKED_ACCOUNTS_KEY, accountGroups.length > 0 ? JSON.stringify(accountGroups) : null);
    data = applyAccountLinks(importedData!, accountGroups);
    selectedPlayerId = representativeId(selectedPlayerId);
    render();
  }

  semesterSelect.addEventListener("change", () => void load(semesterSelect.value));

  // ---- Club overview ----
  /** Average placement as a 1–7 color from the safety scale: about 1.9 or better is green, 3.1 or worse red. */
  const placementTone = (average: number) => Math.min(7, Math.max(1, Math.round(1 + ((average - 1.9) / 1.2) * 6)));

  function renderOverview(semesterData: ClubSemester): void {
    const dates = semesterData.games.map((game) => game.date).sort();
    const mostActive = [...semesterData.players].sort((first, second) => second.gamesPlayed - first.gamesPlayed).slice(0, 10);
    const pairs = topPairs(semesterData.games, 10);
    const weeks = gamesPerWeek(semesterData.games);

    // When the club plays: games each week.
    const activity = columnChart({
      values: weeks.map((week) => week.count),
      labels: weeks.map((week) => formatDate(week.week)),
      tooltips: weeks.map((week) => [t("Week of {date}", { date: formatDate(week.week) }), t("{count} game(s)", { count: week.count })]),
      ariaLabel: t("Ranked games each week"),
    });

    // Most active players: bar length is games played, color is how well they place.
    const mostGames = Math.max(1, ...mostActive.map((player) => player.gamesPlayed));
    const activeBars = create("div", "overview-bars");
    for (const player of mostActive) {
      const row = create("div", "overview-bar-row");
      const track = create("div", "overview-bar-track");
      const bar = create("span", `overview-bar defense-rank-${placementTone(player.averagePlacement)}`);
      bar.style.width = `${(player.gamesPlayed / mostGames) * 100}%`;
      track.append(bar);
      row.append(
        playerLink(player.id, player.name),
        track,
        create("span", "overview-bar-note", t("{games} games · avg {place} · {points}", { games: player.gamesPlayed, place: placeText(player.averagePlacement), points: signed(player.points) })),
      );
      activeBars.append(row);
    }

    // Pairs who meet most: bar length is games together, split by who finished higher.
    const mostTogether = Math.max(1, ...pairs.map((pair) => pair.gamesTogether));
    const pairBars = create("div", "overview-pairs");
    for (const pair of pairs) {
      const row = create("div", "overview-pair");
      const decided = Math.max(1, pair.firstAbove + pair.secondAbove);
      const split = create("div", "overview-split");
      const first = create("span", "overview-split-first", String(pair.firstAbove));
      first.style.flexGrow = String(pair.firstAbove / decided);
      const second = create("span", "overview-split-second", String(pair.secondAbove));
      second.style.flexGrow = String(pair.secondAbove / decided);
      split.append(first, second);
      split.setAttribute("role", "img");
      split.setAttribute("aria-label", t("{first} placed higher {firstCount} times, {second} {secondCount} times, in {games} games together", { first: pair.firstName, firstCount: pair.firstAbove, second: pair.secondName, secondCount: pair.secondAbove, games: pair.gamesTogether }));
      const names = create("div", "overview-pair-names");
      names.append(create("span", "overview-pair-first", pair.firstName), create("span", "overview-pair-games", t("{count} games", { count: pair.gamesTogether })), create("span", "overview-pair-second", pair.secondName));
      // The names sit over their own bar, which is as long as their games together.
      row.style.width = `${Math.max(72, (pair.gamesTogether / mostTogether) * 100)}%`;
      row.append(names, split);
      pairBars.append(row);
    }

    content.replaceChildren(
      card(
        t("Club overview"),
        create("p", "hint", t("Search for a player above, or tap a name below.")),
        tiles(
          statTile(t("Ranked games"), thousands(semesterData.games.length)),
          statTile(t("Players"), String(semesterData.players.length)),
          statTile(t("Dates"), dates.length > 0 ? `${formatDate(dates[0])} – ${formatDate(dates.at(-1)!)}` : "—"),
        ),
        create("h3", "", t("Games each week")),
        activity,
      ),
      card(
        t("Most active players"),
        create("p", "hint", t("Bar length: games played. Color: average placement, green for better, red for worse.")),
        activeBars,
      ),
      card(
        t("Who plays together most"),
        create("p", "hint", t("Bar length: games together. The split shows how often each finished above the other.")),
        pairBars,
      ),
    );
  }

  // ---- One player ----
  function accountsSection(player: ClubPlayer): HTMLElement {
    const section = create("div", "accounts");
    const others = linkedAccounts(accountGroups, player.id)
      .map((id) => importedData!.players.find((candidate) => candidate.id === id))
      .filter((candidate): candidate is ClubPlayer => candidate !== undefined);

    if (others.length > 0) {
      const self = importedData!.players.find((candidate) => candidate.id === player.id);
      const list = create("div", "account-list");
      list.append(create("span", "stat-label", t("Combined accounts:")));
      for (const account of self ? [self, ...others] : others) {
        const chip = create("span", "account-chip", t("{name} ({count} games)", { name: account.name, count: account.gamesPlayed }));
        const unlink = create("button", "account-unlink", t("Unlink"));
        unlink.type = "button";
        unlink.setAttribute("aria-label", t("Unlink {name}", { name: account.name }));
        unlink.addEventListener("click", () => {
          accountGroups = unlinkAccount(accountGroups, account.id);
          selectedPlayerId = account.id === player.id ? others[0].id : player.id;
          applyLinks();
        });
        chip.append(unlink);
        list.append(chip);
      }
      section.append(list);
    }

    const linker = create("details", "account-linker");
    linker.append(create("summary", "", t("Same person with another account? Link it")));
    const row = create("div", "club-control-row");
    let otherAccount: PickerPlayer | null = null;
    const input = playerPicker({
      players: pickerPlayers().filter((candidate) => candidate.id !== player.id),
      label: t("Other account to link"),
      placeholder: t("Other account's name"),
      onSelect: (candidate) => (otherAccount = candidate),
    });
    const button = create("button", "", t("Link"));
    button.type = "button";
    const message = create("p", "status");
    message.setAttribute("aria-live", "polite");
    const showError = (text: string) => {
      message.textContent = text;
      message.classList.add("status-error");
    };
    button.addEventListener("click", () => {
      const other = otherAccount;
      if (!other) return showError(t("Pick an account name from the list first."));
      const problem = linkProblem(importedData!, accountGroups, player.id, other.id);
      if (problem) return showError(problem);
      accountGroups = linkAccounts(accountGroups, player.id, other.id);
      applyLinks();
    });
    row.append(input, button);
    linker.append(
      create(
        "p",
        "hint",
        t("Their games are combined into one player everywhere in this tab. Accounts that ever sat at the same table can't be linked. Links are saved in this browser."),
      ),
      row,
      message,
    );
    section.append(linker);
    return section;
  }

  function summaryCard(stats: PlayerStats): HTMLElement {
    const recentDifference = stats.recentAveragePlacement - stats.averagePlacement;
    const recentNote =
      stats.games > RECENT_GAMES
        ? recentDifference <= 0
          ? t("Last {count}: {place} (better than overall)", { count: RECENT_GAMES, place: placeText(stats.recentAveragePlacement) })
          : t("Last {count}: {place} (worse than overall)", { count: RECENT_GAMES, place: placeText(stats.recentAveragePlacement) })
        : t("2.50 is the middle");
    return card(
      t("Summary"),
      tiles(
        statTile(t("Games"), String(stats.games)),
        statTile(t("Average placement"), placeText(stats.averagePlacement), recentNote),
        statTile(t("Club points"), signed(stats.totalPoints), t("{points} per game", { points: signed(stats.totalPoints / stats.games) })),
        statTile(t("1st or 2nd"), percent(stats.topTwoRate)),
        statTile(t("Average final score"), thousands(stats.averageScore), t("Starting score is 25,000")),
        statTile(t("Ended below 0"), percent(stats.bustRate)),
      ),
    );
  }

  function winsAndLossesCard(stats: PlayerStats): HTMLElement {
    const byPlace = stats.averageScoreByPlace.map((score, index) =>
      statTile(t("Average score when {place}", { place: t(PLACE_NAMES[index]) }), score === null ? "—" : thousands(score)),
    );
    return card(
      t("Wins and losses"),
      create("p", "hint", t("How big the wins and losses are, and how often a placement came down to a few points.")),
      tiles(
        ...byPlace,
        statTile(t("Finished with {points}+", { points: thousands(BIG_WIN_SCORE) }), percent(stats.bigWinRate)),
        statTile(t("Nearly placed higher"), percent(stats.nearlyHigherRate), t("Within {points} of the place above", { points: thousands(CLOSE_FINISH) })),
        statTile(t("Nearly placed lower"), percent(stats.nearlyLowerRate), t("Within {points} of the place below", { points: thousands(CLOSE_FINISH) })),
        statTile(t("Longest run of 1sts"), t("{count} games", { count: stats.longestFirstStreak })),
        statTile(t("Longest run of 4ths"), t("{count} games", { count: stats.longestLastStreak })),
        statTile(t("Longest run without 4th"), t("{count} games", { count: stats.longestStreakWithoutLast })),
        statTile(t("Games since last 4th"), String(stats.currentRunWithoutLast)),
      ),
    );
  }

  function whenAndWhoCard(stats: PlayerStats): HTMLElement {
    const weeks = stats.byWeek;
    return card(
      t("When and against whom"),
      create("h3", "", t("Games per week")),
      columnChart({
        values: weeks.map((week) => week.games),
        labels: weeks.map((week) => formatDate(week.weekStart)),
        tooltips: weeks.map((week) => [
          t("Week of {date}", { date: formatDate(week.weekStart) }),
          t("{count} game(s), average placement {place}", { count: week.games, place: placeText(week.averagePlacement) }),
        ]),
        formatValue: (games) => String(games),
        ariaLabel: t("Games per week: {weeks}", { weeks: weeks.map((week) => `${formatDate(week.weekStart)} ${week.games}`).join(t(", ")) }),
      }),
      create("p", "hint", t("In the bars below, a longer bar is a better average placement (1st fills it). Green beats the player's own average of {overall}, red is worse, and the line marks that average.", { overall: placeText(stats.averagePlacement) })),
      create("h3", "", t("Game of the day")),
      create("p", "hint", t("Average placement in the first game of a day compared with later ones.")),
      placementBars(
        stats.byGameOfDay.map((group) => ({ ...group, label: t(group.label) })),
        stats.averagePlacement,
      ),
      create("h3", "", t("Table strength")),
      create(
        "p",
        "hint",
        t("Games split into thirds by how strong the other three players were (their own average placement; lower is stronger)."),
      ),
      placementBars(
        stats.byTableStrength.map((group) => ({
          ...group,
          label: t("{tables} (opponents' avg {value})", { tables: t(group.label), value: placeText(group.opponentsAverage) }),
        })),
        stats.averagePlacement,
      ),
      create("h3", "", t("Day of the week")),
      placementBars(
        stats.byWeekday.map((day) => ({ ...day, label: t(day.weekday) })),
        stats.averagePlacement,
      ),
    );
  }

  function renderPlayer(semesterData: ClubSemester, player: ClubPlayer): void {
    const stats = playerStats(player.id, semesterData.games);
    const myId = representativeId(readStorage(MY_PLAYER_KEY));
    const isMe = myId === player.id;

    const header = create("section", "card player-header");
    const title = create("div", "player-title");
    title.append(create("h2", "", player.name), create("span", "rank-badge", player.rank));
    const backButton = create("button", "", BACK_LABELS[view]);
    backButton.type = "button";
    backButton.addEventListener("click", () => showPlayer(null));
    const meButton = create("button", isMe ? "me-button me-button-on" : "me-button", isMe ? t("★ This is me") : t("☆ This is me"));
    meButton.type = "button";
    meButton.setAttribute("aria-pressed", String(isMe));
    meButton.addEventListener("click", () => {
      writeStorage(MY_PLAYER_KEY, isMe ? null : player.id);
      render();
    });
    const headerButtons = create("div", "player-buttons");
    const compareButton = create("button", "", t("Compare…"));
    compareButton.type = "button";
    compareButton.addEventListener("click", () => {
      // Compare with yourself when "This is me" is set; otherwise start with this player.
      compareKeys = myId && !isMe ? [myId, player.id] : [player.id];
      openView("compare");
    });
    headerButtons.append(backButton, meButton, compareButton);
    const headerTop = create("div", "player-header-top");
    headerTop.append(title, headerButtons);
    header.append(headerTop, accountsSection(player));

    if (stats.games === 0) {
      content.replaceChildren(header, card(t("No games"), create("p", "", t("{name} has no ranked games in {period}.", { name: player.name, period: periodName(semesterData) }))));
      return;
    }

    // Strong and weak points first, before any reading.
    const sections: HTMLElement[] = [header, glanceCard(semesterData, player), ratingCard(semesterData, player, stats), versusCard(semesterData, stats), styleCard(semesterData, player, stats)];
    if (myId && !isMe) {
      const versusMe = opponentRecords(myId, semesterData.games).find((record) => record.key === player.id);
      const me = findPlayer(myId);
      if (versusMe && me) {
        sections.push(
          card(
            `${me.name} vs ${player.name}`,
            create(
              "p",
              "",
              t("{count} games together. {me} placed higher {above} times and lower {below} times, averaging {mine} to their {theirs}.", {
                count: versusMe.gamesTogether,
                me: me.name,
                above: versusMe.finishedAbove,
                below: versusMe.finishedBelow,
                mine: placeText(versusMe.averagePlacement),
                theirs: placeText(versusMe.opponentAveragePlacement),
              }),
            ),
          ),
        );
      }
    }

    const notesList = create("ul", "insights");
    for (const insight of playerInsights(player.id, semesterData.players.map((entry) => entry.id), semesterData.games, minGames)) {
      const item = create("li", `insight insight-${insight.kind}`);
      const icon = create("span", "insight-icon", INSIGHT_ICONS[insight.kind]);
      icon.setAttribute("aria-hidden", "true");
      const body = create("div", "insight-body");
      body.append(create("span", "insight-label", INSIGHT_LABELS[insight.kind]), create("p", "insight-text", insight.text));
      if (insight.tip) body.append(folded(t("How to improve"), create("p", "insight-tip", insight.tip)));
      item.append(icon, body);
      notesList.append(item);
    }
    sections.push(statGuideCard());
    sections.push(
      card(
        t("Notes"),
        create("p", "hint", t("Compared with the club's regulars (players with at least {count} games) in {period}. Change the minimum in Leaderboards, All players, or Distributions.", { count: minGames, period: periodName(semesterData) })),
        notesList,
      ),
      adviceCard(player, semesterData),
      whoToPlayWithCard(player, semesterData),
    );

    sections.push(
      summaryCard(stats),
      consistencyCard(semesterData, player),
      placementPieCard(stats),
      thenVsNowCard(stats, player),
      card(
        t("Form over time"),
        create(
          "p",
          "hint",
          t("Average placement over the previous {count} games, after each game. Higher on the chart is better; the dashed line is 2.50.", { count: RECENT_GAMES }),
        ),
        lineChart({
          values: stats.rollingPlacement,
          tooltips: stats.timeline.map((game, index) => [
            t("Game {number} · {date}", { number: index + 1, date: formatDate(game.date) }),
            t("{place} place this game", { place: t(PLACE_NAMES[game.place - 1]) }),
            t("Last {count} games: {place}", { count: Math.min(index + 1, RECENT_GAMES), place: placeText(stats.rollingPlacement[index]) }),
          ]),
          domain: [1, 4],
          invert: true,
          ticks: [1, 2, 3, 4],
          formatTick: (value) => t(PLACE_NAMES[value - 1]),
          reference: 2.5,
          ariaLabel: t("Rolling average placement, ending at {place}", { place: placeText(stats.rollingPlacement.at(-1)!) }),
        }),
      ),
      card(
        t("Club points over the semester"),
        create("p", "hint", t("Running total after each game. Hover or touch the line to see a game.")),
        lineChart({
          values: stats.timeline.map((game) => game.runningPoints),
          tooltips: stats.timeline.map((game, index) => [
            t("Game {number} · {date}", { number: index + 1, date: formatDate(game.date) }),
            t("{place} place, {score} points", { place: t(PLACE_NAMES[game.place - 1]), score: thousands(game.score) }),
            t("{points} → total {total}", { points: signed(game.points), total: signed(game.runningPoints) }),
          ]),
          area: true,
          ariaLabel: t("Club points over time, ending at {points}", { points: signed(stats.totalPoints) }),
        }),
      ),
      winsAndLossesCard(stats),
      deeperAnalysisCard(stats),
      bestWorstCard(player, semesterData),
      scoreDistributionCard(stats),
      monthByMonthCard(stats),
      whenAndWhoCard(stats),
    );

    const highlights = create("ul", "highlights");
    if (stats.best) highlights.append(create("li", "", t("Best game: {game}", { game: describeGame(stats.best) })));
    if (stats.worst) highlights.append(create("li", "", t("Toughest game: {game}", { game: describeGame(stats.worst) })));
    const recentRow = create("div", "recent-places");
    recentRow.setAttribute("aria-label", t("Most recent placements, newest first"));
    recentRow.append(
      ...stats.timeline
        .slice(-RECENT_GAMES)
        .reverse()
        .map((game) => {
          const badge = create("span", `place-badge place-${game.place}`, String(game.place));
          badge.title = describeGame(game);
          return badge;
        }),
    );
    sections.push(card(t("Highlights"), highlights, create("h3", "", t("Recent placements (newest first)")), recentRow));

    const opponents = opponentRecords(player.id, semesterData.games);
    const shownOpponents = showAllOpponents ? opponents : opponents.slice(0, OPPONENTS_SHOWN);
    const opponentSection = card(
      t("Who they play with"),
      columnGuide([
        [t("Games"), t("Games where both played at the same table.")],
        [t("Higher–lower"), t("How many of those games {name} finished above that opponent, and how many below. 9–4 means 9 games ahead and 4 behind.", { name: player.name })],
        [t("Their avg"), t("The opponent's average finishing place in those games (1 is best, 4 is worst).")],
        [
          t("Points together"),
          t("{name}'s club points added up over only those games. Each game's club points are (final score − 25,000) ÷ 1,000 plus +45 / +5 / −15 / −35 for 1st to 4th, so 1st with 42,700 is +62.7 and 4th with 5,000 is −55. Positive means {name} gained points with that opponent at the table.", { name: player.name }),
        ],
        [t("Per game"), t("Points together divided by games, so an opponent met twice can be compared fairly with one met twenty times.")],
      ]),
      create("p", "hint", t("Tap a name to see that player's stats.")),
      table(
        [t("Opponent"), t("Games"), t("Higher–lower"), t("Their avg"), t("Points together"), t("Per game")],
        shownOpponents.map((record) => [
          playerLink(record.key, record.name),
          String(record.gamesTogether),
          `${record.finishedAbove}–${record.finishedBelow}`,
          placeText(record.opponentAveragePlacement),
          signed(record.points),
          signed(record.points / record.gamesTogether),
        ]),
      ),
    );
    if (opponents.length > OPPONENTS_SHOWN) {
      const toggle = create("button", "reset", showAllOpponents ? t("Show fewer") : t("Show all {count} opponents", { count: opponents.length }));
      toggle.type = "button";
      toggle.addEventListener("click", () => {
        showAllOpponents = !showAllOpponents;
        render();
      });
      opponentSection.append(toggle);
    }
    sections.push(opponentSection, gameHistoryCard(stats));
    content.replaceChildren(...sections);
  }

  function formatMetric(value: number, format: MetricFormat): string {
    switch (format) {
      case "spread":
        return value.toFixed(2);
      case "points-plain":
        return value.toFixed(1);
      case "placement":
        return placeText(value);
      case "points":
        return signed(value);
      case "score":
        return thousands(value);
      case "percent":
        return percent(value);
      case "count":
        return String(value);
      case "rating":
        return String(Math.round(value));
    }
  }

  function renderLeaderboards(semesterData: ClubSemester): void {
    const myId = representativeId(readStorage(MY_PLAYER_KEY));

    const boards = leaderboards(
      semesterData.players.map((player) => ({ key: player.id, name: player.name })),
      semesterData.games,
      minGames,
      LEADERBOARD_SIZE,
    );
    const grid = create("div", "leaderboard-grid");
    for (const board of boards) {
      const list = create("ol", "leaderboard");
      // Bars show how close each player is to the leader: full for the leader, shorter with the gap
      // to the last one shown (never vanishing), longer always meaning better.
      const values = board.entries.map((entry) => entry.value);
      const best = board.lowerIsBetter ? Math.min(...values) : Math.max(...values);
      const worst = board.lowerIsBetter ? Math.max(...values) : Math.min(...values);
      const closeness = (value: number) => (best === worst ? 1 : (value - worst) / (best - worst));
      for (const entry of board.entries) {
        const isMe = entry.key === myId;
        const item = create("li", isMe ? "leader-row leader-me" : "leader-row");
        const who = create("div", "leader-who");
        const name = create("div", "leader-name");
        name.append(playerLink(entry.key, entry.name));
        if (isMe) name.append(create("span", "leader-you", t("You")));
        const track = create("div", "leader-track");
        const bar = create("span", `leader-bar${entry.rank <= 3 ? ` leader-bar-${entry.rank}` : ""}`);
        bar.style.width = `${25 + 75 * closeness(entry.value)}%`;
        track.append(bar);
        who.append(
          name,
          track,
          create("span", "leader-games", entry.detail ? `${formatDate(entry.detail)} · ${t("{count} games", { count: entry.games })}` : t("{count} games", { count: entry.games })),
        );
        // Medals for the podium; plain numbers after.
        const rank = create("span", entry.rank <= 3 ? `leader-rank leader-medal leader-medal-${entry.rank}` : "leader-rank", String(entry.rank));
        item.append(rank, who, create("span", "leader-value", formatMetric(entry.value, board.format)));
        list.append(item);
      }
      const boardCard = card(board.title, create("p", "hint", board.description));
      boardCard.append(board.entries.length > 0 ? list : create("p", "hint", t("Nobody qualifies yet.")));
      grid.append(boardCard);
    }

    content.replaceChildren(
      card(
        t("Leaderboards"),
        create(
          "p",
          "hint",
          t("Top players across the club. Rates and averages only count players with enough games, so one lucky game can't top a list; totals like games played include everyone. Linked accounts count as one player. Tap a name to see their stats."),
        ),
        create("p", "hint", t("Each bar shows how close a player is to the leader of that list: full for 1st, shortest for the last one shown. Gold, silver, and bronze mark the top three.")),
        minGamesFilter(),
      ),
      grid,
    );
  }

  function rowsFor(semesterData: ClubSemester) {
    return playerRows(
      semesterData.players.map((entry) => ({ key: entry.id, name: entry.name })),
      semesterData.games,
    );
  }

  function openView(next: ClubView): void {
    view = next;
    selectedPlayerId = null;
    render();
    container.scrollIntoView({ block: "start" });
  }

  /** "Minimum games" picker shared by Leaderboards and All players. */
  function minGamesFilter(): HTMLElement {
    const select = create("select");
    select.setAttribute("aria-label", t("Minimum games"));
    for (const option of MIN_GAMES_OPTIONS) {
      const element = create("option", "", option === 1 ? t("any number of games") : t("at least {count} games", { count: option }));
      element.value = String(option);
      element.selected = option === minGames;
      select.append(element);
    }
    select.addEventListener("change", () => {
      minGames = Number(select.value);
      render();
    });
    const row = create("label", "fu-row");
    row.append(create("span", "", t("Count players with")), select);
    return row;
  }

  /** A chart range around some ratings and 1500, on round 50s with a little room. */
  function ratingDomain(ratings: number[]): [number, number] {
    const low = Math.min(START_RATING, ...ratings);
    const high = Math.max(START_RATING, ...ratings);
    return [Math.floor(low / 50) * 50 - 50, Math.ceil(high / 50) * 50 + 50];
  }

  /** The club rating now, where it ranks among the regulars, and how it moved game by game. */
  function ratingCard(semesterData: ClubSemester, player: ClubPlayer, stats: PlayerStats): HTMLElement {
    const regulars = rowsFor(semesterData).filter((row) => row.stats.games >= minGames);
    const rank = 1 + regulars.filter((row) => row.key !== player.id && row.stats.rating > stats.rating).length;
    const summary = create("div", "rating-summary");
    summary.append(
      create("strong", "rating-value", String(Math.round(stats.rating))),
      create(
        "span",
        "rating-note",
        stats.games >= minGames ? t("#{rank} of {count} regulars · from the club site", { rank, count: regulars.length }) : t("From the club site"),
      ),
    );
    const toTime = (date: string) => Date.parse(`${date}T12:00:00Z`);
    const chart = datedLineChart({
      series: [
        {
          name: player.name,
          colorClass: SERIES_CLASSES[0],
          points: stats.ratingHistory.map((point) => ({ x: toTime(point.date), y: Math.round(point.rating), tooltip: t("Rating {rating}", { rating: Math.round(point.rating) }) })),
        },
      ],
      formatDate: (time) => formatDate(new Date(time).toISOString().slice(0, 10)),
      reference: START_RATING,
      // Zoom to the player's own range (always including 1500), so the ups and downs show.
      domain: ratingDomain(stats.ratingHistory.map((point) => point.rating)),
      ariaLabel: t("Rating over time for {name}: now {rating}", { name: player.name, rating: Math.round(stats.rating) }),
    });
    return card(
      t("Rating"),
      create("p", "hint", t("The club site's Rate, game by game: the same number as on the club's ranking page, which counts every semester. The dashed line is 1500, where everyone starts.")),
      summary,
      chart,
    );
  }

  /** How often a player finishes above stronger and weaker opponents, against the ratings' odds, and how tough their tables were. */
  function versusCard(semesterData: ClubSemester, stats: PlayerStats): HTMLElement {
    const row = (label: string, versus: Versus) => {
      const element = create("div", "versus-row");
      element.append(create("strong", "versus-label", label));
      if (versus.meetings === 0) {
        element.append(create("span", "rating-note", t("No meetings yet")));
        return element;
      }
      const actual = versus.above / versus.meetings;
      const expected = versus.expected / versus.meetings;
      const edge = Math.round((actual - expected) * 100);
      const tone = Math.abs(edge) < 2 ? "even" : edge > 0 ? "ahead" : "behind";
      const bar = create("div", `versus-bar odds-${tone}`);
      bar.setAttribute("role", "img");
      bar.setAttribute("aria-label", t("Finished above them {actual}, the ratings expected {expected}", { actual: percent(actual), expected: percent(expected) }));
      const fill = create("span", "versus-fill");
      fill.style.width = `${actual * 100}%`;
      const mark = create("span", "versus-expected");
      mark.style.left = `${expected * 100}%`;
      bar.append(fill, mark);
      element.append(
        create("span", `versus-edge odds-${tone}`, tone === "even" ? t("as expected") : t("{edge} pts vs odds", { edge: `${edge > 0 ? "+" : ""}${edge}` })),
        bar,
        create("span", "rating-note versus-detail", t("Finished above them {actual} of {meetings} times ({percent}); the ratings expected {expected}.", {
          actual: Number(versus.above.toFixed(1)),
          meetings: versus.meetings,
          percent: percent(actual),
          expected: percent(expected),
        })),
      );
      return element;
    };

    const tables = create("p", "odds-tables");
    const opponents = stats.opponentRating;
    if (opponents !== null) {
      const regulars = rowsFor(semesterData).filter((entry) => entry.stats.games >= minGames && entry.stats.opponentRating !== null);
      const clubTables = median(regulars.map((entry) => entry.stats.opponentRating!));
      const tougher = opponents - clubTables;
      tables.append(
        create("strong", "", t("Tables: opponents averaged {rating}", { rating: Math.round(opponents) })),
        " ",
        create(
          "span",
          "rating-note",
          regulars.length === 0
            ? ""
            : Math.abs(tougher) < 5
              ? t("about the same as most regulars ({club})", { club: Math.round(clubTables) })
              : tougher > 0
                ? t("tougher than most regulars ({club})", { club: Math.round(clubTables) })
                : t("easier than most regulars ({club})", { club: Math.round(clubTables) }),
        ),
      );
    }
    return card(
      t("Stronger vs weaker opponents"),
      create("p", "hint", t("Each opponent in each game is one meeting. The bar is how often they finished above that opponent; the thin mark is how often the ratings before the game expected them to.")),
      row(t("Against stronger players"), stats.versusStronger),
      row(t("Against weaker players"), stats.versusWeaker),
      tables,
    );
  }

  /** Every regular as a dot by 1st rate and 4th rate, with this player highlighted and their style named. */
  function styleCard(semesterData: ClubSemester, player: ClubPlayer, stats: PlayerStats): HTMLElement {
    const shownMin = styleMinGames ?? minGames;
    const regulars = rowsFor(semesterData).filter((row) => row.stats.games >= shownMin);
    const rate = (row: { stats: PlayerStats }, place: number) => row.stats.placementCounts[place - 1] / row.stats.games;
    const clubFirst = median(regulars.map((row) => rate(row, 1)));
    const clubFourth = median(regulars.map((row) => rate(row, 4)));
    const mine = { stats };
    const style = playStyle(rate(mine, 1), rate(mine, 4), clubFirst, clubFourth);
    const STYLE_TEXT: Record<PlayStyle, [string, string]> = {
      solid: [t("Solid"), t("Wins often and rarely finishes last.")],
      aggressive: [t("Aggressive"), t("Wins often, but finishes last often too: big swings.")],
      cautious: [t("Cautious"), t("Rarely last, but rarely 1st: safe, steady results.")],
      struggling: [t("Struggling"), t("Fewer 1sts and more 4ths than the club's middle.")],
    };
    const points = regulars.map((row) => ({ x: rate(row, 1), y: rate(row, 4), label: row.name, highlight: row.key === player.id }));
    if (!points.some((point) => point.highlight)) points.push({ x: rate(mine, 1), y: rate(mine, 4), label: player.name, highlight: true });
    const badge = create("div", `style-badge style-${style}`);
    badge.append(create("strong", "", STYLE_TEXT[style][0]), create("span", "", STYLE_TEXT[style][1]));

    // The map's own minimum: few-game players land in the corners by luck and crowd the picture.
    const select = create("select");
    select.setAttribute("aria-label", t("Minimum games on the play-style map"));
    for (const option of MIN_GAMES_OPTIONS) {
      const element = create("option", "", option === 1 ? t("any number of games") : t("at least {count} games", { count: option }));
      element.value = String(option);
      element.selected = option === shownMin;
      select.append(element);
    }
    const filter = create("label", "style-filter");
    filter.append(create("span", "", t("Show players with")), select, create("span", "rating-note", t("{count} shown", { count: regulars.length })));

    const result = card(
      t("Play style"),
      create("p", "hint", t("Each dot is a player: further right means more 1sts, higher means fewer 4ths. The dashed lines are the middle of the players shown.")),
      filter,
      badge,
      scatterChart({
        points,
        xMiddle: clubFirst,
        yMiddle: clubFourth,
        corners: [t("Cautious"), t("Solid"), t("Struggling"), t("Aggressive")],
        cornerClasses: ["style-cautious", "style-solid", "style-struggling", "style-aggressive"],
        activeCorner: (["cautious", "solid", "struggling", "aggressive"] as PlayStyle[]).indexOf(style),
        xLabel: t("1st place"),
        yLabel: t("4th place"),
        upLabel: t("↑ Fewer 4th places"),
        formatX: percent,
        formatY: percent,
        invertY: true,
        ariaLabel: t("Play style: {style}", { style: STYLE_TEXT[style][0] }),
      }),
    );
    select.addEventListener("change", () => {
      styleMinGames = Number(select.value);
      const replacement = styleCard(semesterData, player, stats);
      result.replaceWith(replacement);
      replacement.querySelector("select")?.focus();
    });
    return result;
  }

  /** Headline stats placed among the regulars, then every stat as better (green, right) or worse (red, left) than the club. */
  function glanceCard(semesterData: ClubSemester, player: ClubPlayer): HTMLElement {
    const { tiles, bars, fewGames } = playerGlance(player.id, rowsFor(semesterData), minGames);
    const share = (betterThan: number) => Math.round(betterThan * 100);

    const tileRow = create("div", "glance-tiles");
    for (const { metric, value, clubMedian, betterThan } of tiles) {
      const good = betterThan! >= 0.5;
      const tile = create("div", `glance-tile ${good ? "glance-good" : "glance-bad"}`);
      const meter = create("div", "glance-meter");
      meter.setAttribute("role", "img");
      meter.setAttribute("aria-label", t("Better than {percent}% of regulars", { percent: share(betterThan!) }));
      const marker = create("span", "glance-meter-marker");
      marker.style.left = `${share(betterThan!)}%`;
      meter.append(create("span", "glance-meter-middle"), marker);
      tile.append(
        create("span", "glance-tile-label", metric.label),
        create("span", "glance-tile-value", formatMetric(value, metric.format)),
        meter,
        create("span", "glance-tile-note", `${good ? "▲" : "▼"} ${t("club {value}", { value: formatMetric(clubMedian, metric.format) })}`),
      );
      tileRow.append(tile);
    }

    const chart = create("div", `glance-bars${fewGames ? " glance-few" : ""}`);
    chart.setAttribute("role", "list");
    for (const bar of bars) {
      const row = create("div", "glance-bar-row");
      row.setAttribute("role", "listitem");
      const track = create("div", "glance-bar-track");
      const fill = create("span", `glance-bar-fill ${bar.lean >= 0 ? "glance-bar-better" : "glance-bar-worse"}`);
      // Grows right from the middle when better than the club, left when worse.
      fill.style.width = `${Math.max(1, Math.abs(bar.lean) * 100)}%`;
      track.append(create("span", "glance-bar-middle"), fill);
      row.setAttribute("aria-label", t("{stat}: better than {percent}% of regulars", { stat: bar.label, percent: share(bar.betterThan!) }));
      row.append(create("span", "glance-bar-label", bar.label), track, create("span", "glance-bar-value", formatMetric(bar.value, bar.metric.format)));
      chart.append(row);
    }

    const scale = create("div", "glance-scale");
    scale.setAttribute("aria-hidden", "true");
    scale.append(create("span", "", t("◀ Worse than the club")), create("span", "", t("Better ▶")));

    return card(
      t("At a glance"),
      tileRow,
      create("h3", "", t("Strong and weak points")),
      create("p", "hint", t("Compared with the club's regulars ({count}+ games). Green bars to the right are strengths, red bars to the left are weaknesses; longer means further from the middle of the club.", { count: minGames })),
      ...(fewGames ? [create("p", "luck-note luck-could-be-luck", t("Fewer than {count} games so far: this could be luck.", { count: minGames }))] : []),
      scale,
      chart,
    );
  }

  function pieSlices(stats: PlayerStats) {
    return stats.placementCounts.map((count, index) => ({
      label: t(PLACE_NAMES[index]),
      value: count,
      description: `${percent(count / Math.max(1, stats.games))} · ${t("{count} game(s)", { count })}`,
    }));
  }

  /** A pie of the player's placements; clicking a slice shows those games. */
  function placementPieCard(stats: PlayerStats): HTMLElement {
    const section = card(
      t("Placements"),
      create("p", "hint", t("Share of games finished in each place (an average player gets about 25% of each). Click a slice or a row to see those games.")),
    );
    const body = create("div");
    section.append(body);
    const draw = () => {
      const detail = create("div", "place-detail");
      if (selectedPlace === null) {
        detail.append(create("p", "hint", t("No place selected.")));
      } else {
        const place = selectedPlace + 1;
        const games = stats.timeline.filter((game) => game.place === place);
        const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
        detail.append(
          create("h3", "", t("{place} place: {count} game(s) ({share})", { place: t(PLACE_NAMES[selectedPlace]), count: games.length, share: percent(games.length / stats.games) })),
        );
        if (games.length > 0) {
          detail.append(
            tiles(
              statTile(t("Average final score"), thousands(average(games.map((game) => game.score)))),
              statTile(t("Average club points"), signed(average(games.map((game) => game.points)))),
            ),
            create("h3", "", t("Most recent")),
            table(
              [t("Date"), t("Final score"), t("Club points")],
              games.slice(-5).reverse().map((game) => [formatDate(game.date), thousands(game.score), signed(game.points)]),
            ),
          );
        }
      }
      body.replaceChildren(
        pieChart({
          slices: pieSlices(stats),
          selected: selectedPlace,
          onSelect: (index) => {
            selectedPlace = index;
            draw();
          },
          center: (selected) =>
            selected === null
              ? [String(stats.games), "games"]
              : [percent(stats.placementCounts[selected] / stats.games), t("{place} place", { place: t(PLACE_NAMES[selected]) })],
          ariaLabel: t("Placements: {slices}", { slices: pieSlices(stats).map((slice) => `${slice.label} ${slice.description}`).join(t(", ")) }),
        }),
        detail,
      );
      if (selectedPlace === null) detail.remove();
    };
    draw();
    return section;
  }

  /** One pie per compared player; choosing a place highlights it in every pie. */
  function comparePiesCard(series: { name: string; colorClass: string; stats: PlayerStats }[]): HTMLElement {
    const section = card(
      t("Placements"),
      create("p", "hint", t("Each player's share of games in each place. Click a slice or row to compare that place across everyone.")),
    );
    const body = create("div");
    section.append(body);
    const draw = () => {
      const pies = create("div", "compare-pies");
      for (const { name, colorClass, stats } of series) {
        const column = create("div", "compare-pie");
        const heading = create("h3");
        heading.append(create("span", `chart-legend-key ${colorClass}`), name);
        column.append(
          heading,
          pieChart({
            slices: pieSlices(stats),
            selected: selectedPlace,
            onSelect: (index) => {
              selectedPlace = index;
              draw();
            },
            center: (selected) =>
              selected === null
                ? [String(stats.games), "games"]
                : [percent(stats.placementCounts[selected] / stats.games), t("{place} place", { place: t(PLACE_NAMES[selected]) })],
            ariaLabel: t("{name} placements: {slices}", { name, slices: pieSlices(stats).map((slice) => `${slice.label} ${slice.description}`).join(t(", ")) }),
            size: 160,
          }),
        );
        pies.append(column);
      }
      body.replaceChildren(pies);
      if (selectedPlace !== null) {
        const place = selectedPlace;
        body.append(
          create(
            "p",
            "distribution-you",
            t("{place} place: {players}", { place: t(PLACE_NAMES[place]), players: series.map(({ name, stats }) => `${name} ${percent(stats.placementCounts[place] / stats.games)}`).join(" · ") }),
          ),
        );
      }
    };
    draw();
    return section;
  }

  /** How much the player's results vary from game to game (standard deviation), compared with the club's regulars. */
  function consistencyCard(semesterData: ClubSemester, player: ClubPlayer): HTMLElement {
    const rows = rowsFor(semesterData);
    const me = rows.find((row) => row.key === player.id);
    const regulars = rows.filter((row) => row.key !== player.id && row.stats.games >= minGames);
    if (!me || regulars.length === 0) {
      return card(t("Consistency (standard deviation)"), create("p", "hint", t("Nobody to compare with at this games minimum.")));
    }
    const measures: {
      metricId: string;
      label: string;
      /** Used in sentences, e.g. "Placements are steadier than most of the club." */
      plural: string;
      unit: (value: number) => string;
    }[] = [
      { metricId: "spread", label: t("Placement (places)"), plural: t("Placements"), unit: (value) => value.toFixed(2) },
      { metricId: "score-sd", label: t("Final score (points)"), plural: t("Final scores"), unit: (value) => thousands(value) },
      { metricId: "points-sd", label: t("Club points per game"), plural: t("Club points per game"), unit: (value) => value.toFixed(1) },
    ];
    const tableRows: string[][] = [];
    const sentences: string[] = [];
    for (const measure of measures) {
      const metric = findMetric(measure.metricId);
      const value = metric.value(me.stats)!;
      const others = regulars.map((row) => metric.value(row.stats)!);
      const steadier = shareBetterThan(metric, value, others) ?? 0.5;
      tableRows.push([measure.label, measure.unit(value), measure.unit(median(others)), `${Math.round(steadier * 100)}%`]);
      if (steadier >= 0.7) sentences.push(t("{measure} vary less than most of the club.", { measure: measure.plural }));
      else if (steadier <= 0.3) sentences.push(t("{measure} vary more than most of the club.", { measure: measure.plural }));
    }
    return card(
      t("Consistency (standard deviation)"),
      create(
        "p",
        "hint",
        t("The standard deviation is how far a typical game lands from this player's own average. Small = steady, predictable results; large = boom or bust. Example: a placement standard deviation of 0.5 means games usually finish within about half a place of the player's average. “Steadier than” is the share of regulars (at least {count} games) whose results vary more.", { count: minGames }),
      ),
      create("p", "distribution-you", sentences.length > 0 ? sentences.join(" ") : t("Results vary about as much as a typical regular's.")),
      table([t("Measure"), t("Std. dev."), t("Club median"), t("Steadier than")], tableRows),
      create(
        "p",
        "stat-note",
        t("For reference: someone who finishes 1st, 2nd, 3rd, and 4th equally often has a placement standard deviation of {value}.", { value: standardDeviation([1, 2, 3, 4]).toFixed(2) }),
      ),
    );
  }

  function scoreDistributionCard(stats: PlayerStats): HTMLElement {
    const buckets = stats.scoreBuckets;
    return card(
      t("Final score distribution"),
      create("p", "hint", t("How often games ended in each score range. Everyone starts with 25,000.")),
      columnChart({
        values: buckets.map((bucket) => bucket.games),
        labels: buckets.map((bucket) => t(bucket.label)),
        tooltips: buckets.map((bucket) => [
          t("Final score {range}", { range: t(bucket.label) }),
          t("{count} game(s) ({share})", { count: bucket.games, share: percent(bucket.games / stats.games) }),
        ]),
        formatValue: (games) => (games > 0 ? String(games) : ""),
        ariaLabel: t("Final scores: {buckets}", { buckets: buckets.map((bucket) => `${t(bucket.label)} ${bucket.games}`).join(t(", ")) }),
      }),
    );
  }

  function monthName(month: string): string {
    const [year, monthNumber] = month.split("-").map(Number);
    return new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleDateString(dateLocale(), {
      month: "long",
      year: year === new Date().getFullYear() ? undefined : "numeric",
      timeZone: "UTC",
    });
  }

  /** The player against themselves: first games vs recent games, or one month vs another. */
  function thenVsNowCard(stats: PlayerStats, player: ClubPlayer): HTMLElement {
    const played = stats.timeline;
    const title = t("Then vs now");
    const semesterIds = availableSemesters();
    const enoughHere = played.length >= MIN_PERIOD_GAMES * 2;
    if (!enoughHere && semesterIds.length < 2) {
      return card(title, create("p", "hint", t("Needs at least {count} games to compare.", { count: MIN_PERIOD_GAMES * 2 })));
    }
    const months = monthsPlayed(played);
    let mode: "games" | "months" | "semesters" = enoughHere ? "games" : "semesters";
    /** Counts draws, so a slow semester load can't overwrite a newer choice. */
    let drawNumber = 0;
    const sizes = [5, 10, 20].filter((size) => size * 2 <= played.length);
    let size = defaultPeriodSize(played.length);
    let thenMonth = months[0];
    let nowMonth = months.at(-1)!;

    const controls = create("div", "then-now-controls");
    const body = create("div", "then-now-body");
    const result = card(title, create("p", "hint", t("This player compared with themselves: their first games against their most recent, one month against another, or every semester side by side.")), controls, body);

    /** The player's games and rating history in one semester, with the same linked accounts as here. */
    async function semesterGames(id: string): Promise<{ games: PlayerStats["timeline"]; ratingHistory: PlayerStats["ratingHistory"] }> {
      const linked = applyAccountLinks(await loadSemester(id), accountGroups);
      const semesterStats = playerStats(player.id, linked.games);
      return { games: semesterStats.timeline, ratingHistory: semesterStats.ratingHistory };
    }

    function monthSelect(label: string, get: () => string, set: (month: string) => void): HTMLElement {
      const wrapper = create("label", "then-now-month");
      const select = create("select");
      for (const month of months) {
        const option = create("option", "", monthName(month));
        option.value = month;
        select.append(option);
      }
      select.value = get();
      select.addEventListener("change", () => {
        set(select.value);
        draw();
      });
      wrapper.append(create("span", "choice-label", label), select);
      return wrapper;
    }

    function drawControls(): void {
      controls.replaceChildren();
      const modes: { value: typeof mode; label: string }[] = [
        ...(enoughHere ? [{ value: "games" as const, label: t("First vs recent games") }] : []),
        ...(enoughHere && months.length >= 2 ? [{ value: "months" as const, label: t("Two months") }] : []),
        ...(semesterIds.length >= 2 ? [{ value: "semesters" as const, label: t("Every semester") }] : []),
      ];
      if (modes.length >= 2) {
        buildSegmented(
          controls,
          t("Compare"),
          modes,
          () => mode,
          (value) => (mode = value),
          () => draw(),
          true,
        )();
      }
      if (mode === "games") {
        const options = [...new Set([...sizes, Math.floor(played.length / 2)])].sort((first, second) => first - second);
        if (options.length > 1) {
          buildSegmented(
            controls,
            t("Games each side"),
            options.map((value) => ({ value: String(value), label: value === Math.floor(played.length / 2) && !sizes.includes(value) ? t("Half ({count})", { count: value }) : String(value) })),
            () => String(size),
            (value) => (size = Number(value)),
            () => draw(),
            true,
          )();
        }
      } else if (mode === "months") {
        const row = create("div", "then-now-months");
        row.append(
          monthSelect(t("Then"), () => thenMonth, (month) => (thenMonth = month)),
          monthSelect(t("Now"), () => nowMonth, (month) => (nowMonth = month)),
        );
        controls.append(row);
      }
    }

    /** "○ Then: first 10 games · Aug 26 – Aug 29": which games each side is, in plain words. */
    function periodKey(side: "then" | "now", summary: PeriodSummary): HTMLElement {
      const key = create("div", `then-now-key then-now-key-${side}`);
      const name =
        mode === "games"
          ? side === "then"
            ? t("Then: first {count} games", { count: summary.games })
            : t("Now: last {count} games", { count: summary.games })
          : side === "then"
              ? t("Then: {month} ({count} games)", { month: monthName(thenMonth), count: summary.games })
              : t("Now: {month} ({count} games)", { month: monthName(nowMonth), count: summary.games });
      const dates = summary.lastDate === summary.firstDate ? formatDate(summary.firstDate) : `${formatDate(summary.firstDate)} – ${formatDate(summary.lastDate)}`;
      key.append(create("span", `then-now-dot then-now-dot-${side}`), create("strong", "", name), create("span", "then-now-key-dates", dates));
      return key;
    }

    /**
     * Where a stat's value sits on its track, from 0 (left, worse) to 1 (right, better): lower-is-better
     * stats are flipped, so moving right always means improving.
     */
    function trackPosition(change: StatChange, value: number): number {
      const fixed: Partial<Record<StatChange["id"], [number, number]>> = {
        averagePlacement: [1, 4],
        firstRate: [0, 1],
        lastRate: [0, 1],
        topTwoRate: [0, 1],
        placementSpread: [0, 1.6],
      };
      let [low, high] = fixed[change.id] ?? [Math.min(change.then, change.now), Math.max(change.then, change.now)];
      if (!fixed[change.id]) {
        const room = Math.max((high - low) * 0.6, change.id === "averageScore" ? 3000 : change.id === "pointsPerGame" ? 5 : 15);
        low -= room;
        high += room;
      }
      const share = Math.min(1, Math.max(0, (value - low) / (high - low)));
      return LOWER_IS_BETTER_STATS.has(change.id) ? 1 - share : share;
    }

    /** One line per stat: name, then value, a track (right is better) with a bar from then to now, now value. */
    function changeRow(change: StatChange): HTMLElement[] {
      const track = create("div", `then-now-track then-now-${change.direction}`);
      track.setAttribute("role", "img");
      track.setAttribute("aria-label", t("{stat}: {then} then, {now} now", { stat: statLabels[change.id], then: format(change.id, change.then), now: format(change.id, change.now) }));
      const thenAt = trackPosition(change, change.then) * 100;
      const nowAt = trackPosition(change, change.now) * 100;
      const span = create("span", "then-now-span");
      span.style.left = `${Math.min(thenAt, nowAt)}%`;
      span.style.width = `${Math.abs(nowAt - thenAt)}%`;
      if (nowAt < thenAt) span.classList.add("then-now-span-left");
      const dot = (side: "then" | "now", at: number) => {
        const element = create("span", `then-now-dot then-now-dot-${side}`);
        element.style.left = `${at}%`;
        return element;
      };
      track.append(span, dot("then", thenAt), dot("now", nowAt));
      return [
        create("span", "then-now-label", statLabels[change.id]),
        create("span", "then-now-value", format(change.id, change.then)),
        track,
        create("span", `then-now-value then-now-value-now then-now-${change.direction}`, format(change.id, change.now)),
      ];
    }

    const statLabels: Record<StatChange["id"], string> = {
      averagePlacement: t("Avg place"),
      firstRate: t("1st place"),
      lastRate: t("4th place"),
      topTwoRate: t("Top 2"),
      averageScore: t("Avg score"),
      pointsPerGame: t("Pts/game"),
      placementSpread: t("Steadiness"),
      ratingAtEnd: t("Rating"),
    };
    const format = (id: StatChange["id"], value: number) =>
      id === "averagePlacement" || id === "placementSpread"
        ? placeText(value)
        : id === "firstRate" || id === "lastRate" || id === "topTwoRate"
          ? percent(value)
          : id === "pointsPerGame"
            ? signed(value)
            : thousands(value);

    function draw(): void {
      drawControls();
      body.replaceChildren();
      const thisDraw = ++drawNumber;
      if (mode === "semesters") {
        body.append(create("p", "hint", t("Loading {semester}…", { semester: t("every semester") })));
        const oldestFirst = [...semesterIds].reverse();
        Promise.all(oldestFirst.map(semesterGames))
          .then((all) => {
            if (thisDraw !== drawNumber) return;
            const seasons = oldestFirst
              .map((id, index) => ({ id, summary: summarizePeriod(all[index].games, all[index].ratingHistory), games: all[index].games }))
              .filter((season) => season.games.length > 0);
            body.replaceChildren();
            if (seasons.length < 2) {
              body.append(create("p", "hint", t("{name} has games in only one semester so far.", { name: player.name })));
              return;
            }
            showSemesters(seasons);
          })
          .catch((error) => {
            if (thisDraw !== drawNumber) return;
            body.replaceChildren(create("p", "hint", String(error)));
          });
        return;
      }
      const { then, now } =
        mode === "games" ? firstAndRecent(played, size) : { then: gamesInMonth(played, thenMonth), now: gamesInMonth(played, nowMonth) };
      if (then.length === 0 || now.length === 0) {
        body.append(create("p", "hint", t("No games in one of these months.")));
        return;
      }
      if (mode === "months" && thenMonth === nowMonth) {
        body.append(create("p", "hint", t("Pick two different months.")));
        return;
      }
      showComparison(then, now, stats.ratingHistory, stats.ratingHistory);
    }

    /**
     * Every semester side by side, oldest first: the summary compares the first and the latest, and each
     * value is green or red by whether it beat the semester before.
     */
    function showSemesters(seasons: { id: string; summary: PeriodSummary; games: PlayerGame[] }[]): void {
      const first = seasons[0];
      const latest = seasons.at(-1)!;
      body.append(verdictBox(first.games, latest.games, statChanges(first.summary, latest.summary), t("{first} → {latest}", { first: first.id, latest: latest.id })));
      const table = create("div", "then-now-seasons");
      table.style.setProperty("--seasons", String(seasons.length));
      table.append(create("span", "then-now-seasons-corner"));
      for (const season of seasons) {
        const head = create("span", "then-now-seasons-head");
        head.append(create("strong", "", season.id), create("span", "", t("{count} games", { count: season.summary.games })));
        if (season === first) {
          head.classList.add("then-now-seasons-start");
          head.append(create("span", "then-now-start-tag", t("start")));
        }
        table.append(head);
      }
      const ids = statChanges(first.summary, latest.summary).map((change) => change.id);
      for (const id of ids) {
        table.append(create("span", "then-now-label", statLabels[id]));
        seasons.forEach((season, index) => {
          const value = season.summary[id];
          const previous = index > 0 ? statChanges(seasons[index - 1].summary, season.summary).find((change) => change.id === id) : undefined;
          const cell = create("span", `then-now-seasons-cell ${previous ? `then-now-${previous.direction}` : "then-now-seasons-start"}`, value === null ? "–" : format(id, value));
          table.append(cell);
        });
      }
      const scroller = create("div", "then-now-seasons-scroll");
      scroller.append(table);
      body.append(
        scroller,
        create("p", "hint", t("The first semester is the starting point (outlined). After it, green is better than the semester before, red is worse, and gray is about the same.")),
      );
    }

    /** "Placing worse now: 1.70 → 2.50", how many stats got better and worse, and whether it could be luck. */
    function verdictBox(then: PlayerGame[], now: PlayerGame[], changes: StatChange[], span?: string): HTMLElement {
      const placement = changes.find((change) => change.id === "averagePlacement")!;
      const luck = changeLuck(then, now, stats.placementSpread);
      const better = changes.filter((change) => change.direction === "better").length;
      const worse = changes.filter((change) => change.direction === "worse").length;
      const verdict = create("div", `then-now-verdict then-now-${placement.direction}`);
      verdict.append(
        create(
          "strong",
          "",
          placement.direction === "better"
            ? t("Placing better now: {then} → {now}", { then: placeText(placement.then), now: placeText(placement.now) })
            : placement.direction === "worse"
              ? t("Placing worse now: {then} → {now}", { then: placeText(placement.then), now: placeText(placement.now) })
              : t("About the same: {then} → {now}", { then: placeText(placement.then), now: placeText(placement.now) }),
        ),
        create("span", "then-now-tally", span ? `${span} · ${t("{better} stats better, {worse} worse", { better, worse })}` : t("{better} stats better, {worse} worse", { better, worse })),
      );
      if (placement.direction !== "same") verdict.append(create("span", `then-now-luck luck-${luck.verdict}`, luck.text));
      return verdict;
    }

    /** The summary box, the key naming each side, and one track per stat. */
    function showComparison(then: PlayerGame[], now: PlayerGame[], thenRatings: PlayerStats["ratingHistory"], nowRatings: PlayerStats["ratingHistory"]): void {
      const thenSummary = summarizePeriod(then, thenRatings);
      const nowSummary = summarizePeriod(now, nowRatings);
      const changes = statChanges(thenSummary, nowSummary);
      const verdict = verdictBox(then, now, changes);

      const keys = create("div", "then-now-keys");
      keys.append(periodKey("then", thenSummary), periodKey("now", nowSummary));
      const rows = create("div", "then-now-rows");
      const ends = create("span", "then-now-ends");
      ends.append(create("span", "", t("← worse")), create("span", "", t("better →")));
      rows.append(create("span"), create("span", "then-now-col", t("Then")), ends, create("span", "then-now-col", t("Now")), ...changes.flatMap(changeRow));
      body.append(verdict, keys, rows);
    }

    draw();
    return result;
  }

  function monthByMonthCard(stats: PlayerStats): HTMLElement {
    return card(
      t("Month by month"),
      table(
        [t("Month"), t("Games"), t("Avg place"), t("Points")],
        stats.byMonth.map((month) => [monthName(month.month), String(month.games), placeText(month.averagePlacement), signed(month.points)]),
      ),
    );
  }

  function renderAllPlayers(semesterData: ClubSemester): void {
    const metrics = TABLE_METRIC_IDS.map(findMetric);
    const search = create("input");
    search.type = "search";
    search.placeholder = t("Filter by name");
    search.setAttribute("aria-label", t("Filter players by name"));
    search.value = tableSearch;

    const sortMetric = findMetric(tableSort.metricId);
    const query = tableSearch.trim().toLowerCase();
    const rows = rowsFor(semesterData)
      .filter((row) => row.stats.games >= minGames && row.name.toLowerCase().includes(query))
      .map((row) => ({ row, sortValue: sortMetric.value(row.stats) }))
      .sort((first, second) => {
        // Players without a value (e.g. recent form with few games) go last.
        if (first.sortValue === null) return 1;
        if (second.sortValue === null) return -1;
        const difference = (first.sortValue - second.sortValue) * (tableSort.descending ? -1 : 1);
        return difference || first.row.name.localeCompare(second.row.name);
      });

    const element = create("table", "data-table player-table");
    const head = create("tr");
    head.append(create("th", "", "#"), create("th", "sticky-column", t("Player")));
    for (const metric of metrics) {
      const th = create("th", "numeric");
      const button = create("button", "sort-button", metric.short);
      button.type = "button";
      button.title = metric.description;
      const isSorted = metric.id === tableSort.metricId;
      th.setAttribute("aria-sort", isSorted ? (tableSort.descending ? "descending" : "ascending") : "none");
      if (isSorted) button.append(tableSort.descending ? " ▼" : " ▲");
      button.addEventListener("click", () => {
        tableSort = isSorted
          ? { metricId: metric.id, descending: !tableSort.descending }
          : { metricId: metric.id, descending: metric.direction !== "lower" };
        render();
      });
      th.append(button);
      head.append(th);
    }
    element.append(create("thead"));
    element.tHead!.append(head);
    const body = create("tbody");
    const myId = representativeId(readStorage(MY_PLAYER_KEY));
    // Heat map: each cell tinted by how it compares with everyone shown, green (better) to red (worse).
    const shown = new Map(metrics.map((metric) => [metric.id, rows.map(({ row }) => metric.value(row.stats)).filter((value): value is number => value !== null)]));
    const heat = (metric: (typeof metrics)[number], value: number) => {
      const share = shareBetterThan(metric, value, shown.get(metric.id)!);
      return share === null ? "" : ` heat heat-${Math.round(1 + (1 - share) * 6)}`;
    };
    rows.forEach(({ row }, index) => {
      const tableRow = create("tr", row.key === myId ? "leader-me" : "");
      const nameCell = create("td", "sticky-column");
      nameCell.append(playerLink(row.key, row.name));
      tableRow.append(create("td", "numeric", String(index + 1)), nameCell);
      for (const metric of metrics) {
        const value = metric.value(row.stats);
        const sorted = metric.id === tableSort.metricId ? " sorted-column" : "";
        tableRow.append(create("td", `numeric${value === null ? "" : heat(metric, value)}${sorted}`, value === null ? "—" : formatMetric(value, metric.format)));
      }
      body.append(tableRow);
    });
    element.append(body);
    const scroller = create("div", "table-scroll");
    scroller.append(element);

    const controlsRow = create("div", "club-control-row");
    controlsRow.append(search);
    content.replaceChildren(
      card(
        t("All players"),
        create("p", "hint", t("Every player and their main stats. Tap a column heading to sort by it (tap again to flip the order), or a name to open that player. Scroll sideways for more columns.")),
        create("p", "hint", t("Cell colors compare each stat with everyone shown: green is better, red is worse. Stats where neither is better stay plain.")),
        controlsRow,
        minGamesFilter(),
        create("p", "stat-note", t("{count} player(s) shown.", { count: rows.length })),
      ),
      card("", scroller),
    );
    // Keep typing in the search box without losing focus to the redraw.
    search.addEventListener("input", () => {
      tableSearch = search.value;
      const position = search.selectionStart;
      render();
      const replacement = content.querySelector<HTMLInputElement>(`input[aria-label="${t("Filter players by name")}"]`);
      replacement?.focus();
      replacement?.setSelectionRange(position, position);
    });
  }

  /** Adds a player to the comparison (ignoring duplicates and anything past the limit). */
  function addToCompare(id: string): void {
    const key = representativeId(id);
    if (!key || compareKeys.includes(key) || compareKeys.length >= MAX_COMPARED) return;
    compareKeys = [...compareKeys, key];
    showAllSharedGames = false;
    render();
  }

  function compareChips(players: ClubPlayer[]): HTMLElement {
    const chips = create("div", "compare-chips");
    players.forEach((player, index) => {
      const chip = create("span", "compare-chip");
      const remove = create("button", "account-unlink", "×");
      remove.type = "button";
      remove.setAttribute("aria-label", t("Remove {name} from the comparison", { name: player.name }));
      remove.addEventListener("click", () => {
        compareKeys = compareKeys.filter((key) => key !== player.id);
        render();
      });
      chip.append(create("span", `chart-legend-key ${SERIES_CLASSES[index]}`), player.name, remove);
      chips.append(chip);
    });
    if (players.length < MAX_COMPARED) {
      chips.append(
        playerPicker({
          players: pickerPlayers().filter((candidate) => !compareKeys.includes(candidate.id)),
          label: t("Add a player to compare"),
          placeholder: players.length === 0 ? t("Pick a player") : t("Add another player"),
          onSelect: (candidate) => addToCompare(candidate.id),
        }),
      );
    }
    return chips;
  }

  /** Two players' games together as one bar, split by how often each finished above the other, in their colors. */
  function splitBar(firstName: string, secondName: string, firstAbove: number, secondAbove: number, games: number, firstColor: string, secondColor: string): HTMLElement {
    const row = create("div", "overview-pair compare-pair");
    const names = create("div", "overview-pair-names");
    names.append(
      create("span", `overview-pair-first ${firstColor}-text`, firstName),
      create("span", "overview-pair-games", t("{count} games", { count: games })),
      create("span", `overview-pair-second ${secondColor}-text`, secondName),
    );
    const split = create("div", "overview-split");
    if (games === 0) {
      split.classList.add("overview-split-empty");
      split.append(create("span", "", t("Never at the same table")));
    } else {
      const decided = Math.max(1, firstAbove + secondAbove);
      const left = create("span", `overview-split-first ${firstColor}`, String(firstAbove));
      left.style.flexGrow = String(firstAbove / decided);
      const right = create("span", `overview-split-second ${secondColor}`, String(secondAbove));
      right.style.flexGrow = String(secondAbove / decided);
      split.append(left, right);
    }
    split.setAttribute("role", "img");
    split.setAttribute("aria-label", t("{first} placed higher {firstCount} times, {second} {secondCount} times, in {games} games together", { first: firstName, firstCount: firstAbove, second: secondName, secondCount: secondAbove, games }));
    row.append(names, split);
    return row;
  }

  /** The record between each pair of compared players. */
  function pairwiseCard(players: ClubPlayer[], semesterData: ClubSemester): HTMLElement {
    if (players.length === 2) {
      return headToHeadCard(players[0], players[1], semesterData);
    }
    const pairs = create("div", "overview-pairs");
    for (let first = 0; first < players.length; first++) {
      for (let second = first + 1; second < players.length; second++) {
        const record = headToHead(players[first].id, players[second].id, semesterData.games);
        pairs.append(splitBar(players[first].name, players[second].name, record.firstAbove, record.secondAbove, record.games.length, SERIES_CLASSES[first], SERIES_CLASSES[second]));
      }
    }
    const allTogether = semesterData.games.filter((game) =>
      players.every((player) => game.seats.some((seat) => seat.playerId === player.id)),
    ).length;
    return card(
      t("Against each other"),
      create("p", "hint", t("Placed higher: how many times each finished above the other in their games together. Compare just two players to see their games listed.")),
      pairs,
      create("p", "stat-note", t("All {count} at the same table: {games} game(s).", { count: players.length, games: allTogether })),
    );
  }

  function headToHeadCard(first: ClubPlayer, second: ClubPlayer, semesterData: ClubSemester): HTMLElement {
    const record = headToHead(first.id, second.id, semesterData.games);
    if (record.games.length === 0) {
      return card(`${first.name} vs ${second.name}`, create("p", "", t("They haven't played at the same table in {period}.", { period: periodName(semesterData) })));
    }
    const content: HTMLElement[] = [
      splitBar(first.name, second.name, record.firstAbove, record.secondAbove, record.games.length, SERIES_CLASSES[0], SERIES_CLASSES[1]),
      tiles(
        statTile(t("Games together"), String(record.games.length)),
        statTile(t("{name} placed higher", { name: first.name }), String(record.firstAbove)),
        statTile(t("{name} placed higher", { name: second.name }), String(record.secondAbove)),
        statTile(t("{name} avg place", { name: first.name }), placeText(record.firstAveragePlacement), t("{points} points", { points: signed(record.firstPoints) })),
        statTile(t("{name} avg place", { name: second.name }), placeText(record.secondAveragePlacement), t("{points} points", { points: signed(record.secondPoints) })),
      ),
    ];
    content.push(...rivalrySections(first, second, semesterData));
    const shown = showAllSharedGames ? record.games : record.games.slice(0, SHARED_GAMES_SHOWN);
    content.push(
      create("h3", "", t("Their games together (newest first)")),
      table(
        [t("Date"), first.name, second.name],
        shown.map((game) => [
          formatDate(game.date),
          `${t(PLACE_NAMES[game.firstPlace - 1])} · ${thousands(game.firstScore)}`,
          `${t(PLACE_NAMES[game.secondPlace - 1])} · ${thousands(game.secondScore)}`,
        ]),
      ),
    );
    if (record.games.length > SHARED_GAMES_SHOWN) {
      const toggle = create("button", "reset", showAllSharedGames ? t("Show fewer") : t("Show all {count} games", { count: record.games.length }));
      toggle.type = "button";
      toggle.addEventListener("click", () => {
        showAllSharedGames = !showAllSharedGames;
        render();
      });
      content.push(toggle);
    }
    return card(`${first.name} vs ${second.name}`, ...content);
  }

  /** Deeper head-to-head: the lead over time, odds vs reality, how their places pair up, and each one's results with and without the other. */
  function rivalrySections(first: ClubPlayer, second: ClubPlayer, semesterData: ClubSemester): HTMLElement[] {
    const result = rivalry(first.id, second.id, semesterData.games);
    if (!result) return [];
    const [firstColor, secondColor] = SERIES_CLASSES;
    const sections: HTMLElement[] = [];

    // 1. The running lead.
    const lead = result.runningLead.at(-1)!;
    const leader = lead === 0 ? null : lead > 0 ? first : second;
    sections.push(
      create("h3", "", t("Who's ahead over time")),
      create(
        "p",
        "hint",
        t("Each game together moves the line up when {first} finishes above {second}, down when {second} does.", { first: first.name, second: second.name }),
      ),
      (() => {
        const key = create("p", "rivalry-lead-key");
        key.append(
          create("span", `${firstColor}-text`, t("↑ {name} ahead", { name: first.name })),
          create("strong", "", leader ? t("Now: {name} +{count}", { name: leader.name, count: Math.abs(lead) }) : t("Now: level")),
          create("span", `${secondColor}-text`, t("↓ {name} ahead", { name: second.name })),
        );
        return key;
      })(),
      lineChart({
        values: result.runningLead,
        tooltips: result.meetings.map((meeting, index) => [
          t("Game {number} · {date}", { number: index + 1, date: formatDate(meeting.date) }),
          `${first.name}: ${t(PLACE_NAMES[meeting.firstPlace - 1])} · ${second.name}: ${t(PLACE_NAMES[meeting.secondPlace - 1])}`,
          result.runningLead[index] === 0
            ? t("Level")
            : t("{name} ahead by {count}", { name: result.runningLead[index] > 0 ? first.name : second.name, count: Math.abs(result.runningLead[index]) }),
        ]),
        formatTick: (value) => `${value > 0 ? "+" : ""}${value}`,
        reference: 0,
        area: true,
        ariaLabel: leader ? t("{name} ahead by {count}", { name: leader.name, count: Math.abs(lead) }) : t("Level"),
      }),
    );

    // 2. Odds vs reality.
    const actual = result.firstAboveShare;
    const expected = result.expectedFirstAboveShare;
    const edge = Math.round((actual - expected) * 100);
    const beating = Math.abs(edge) < 3 ? null : edge > 0 ? first : second;
    const odds = create("div", "rivalry-odds");
    const bar = create("div", "rivalry-odds-bar");
    bar.setAttribute("role", "img");
    bar.setAttribute("aria-label", t("{name} finished above {other} {actual}; the ratings expected {expected}", { name: first.name, other: second.name, actual: percent(actual), expected: percent(expected) }));
    const firstPart = create("span", `rivalry-odds-first ${firstColor}`, percent(actual));
    firstPart.style.flexGrow = String(actual);
    const secondPart = create("span", `rivalry-odds-second ${secondColor}`, percent(1 - actual));
    secondPart.style.flexGrow = String(1 - actual);
    const mark = create("span", "rivalry-odds-mark");
    mark.style.left = `${expected * 100}%`;
    bar.append(firstPart, secondPart, mark);
    odds.append(
      bar,
      create(
        "p",
        "rivalry-verdict",
        beating
          ? t("{name} does {edge} pts better against {other} than the ratings expected ({expected} → {actual}).", {
              name: beating.name,
              other: beating === first ? second.name : first.name,
              edge: Math.abs(edge),
              expected: percent(beating === first ? expected : 1 - expected),
              actual: percent(beating === first ? actual : 1 - actual),
            })
          : t("About what the ratings expected: neither has an edge beyond their overall strength."),
      ),
    );
    sections.push(
      create("h3", "", t("Odds vs reality")),
      create("p", "hint", t("The bar splits their games by who finished higher. The thin mark is where the ratings before each game expected the split to be.")),
      odds,
    );

    // 3. How their places pair up.
    const most = Math.max(...result.grid.flat());
    const grid = create("div", "rivalry-grid");
    grid.setAttribute("role", "table");
    grid.append(create("span", "rivalry-grid-corner", `${first.name.slice(0, 8)} ↓ · ${second.name.slice(0, 8)} →`));
    for (let place = 1; place <= 4; place++) grid.append(create("span", `rivalry-grid-head ${secondColor}-text`, t(PLACE_NAMES[place - 1])));
    result.grid.forEach((row, firstIndex) => {
      grid.append(create("span", `rivalry-grid-head ${firstColor}-text`, t(PLACE_NAMES[firstIndex])));
      row.forEach((count, secondIndex) => {
        const cell = create("span", "rivalry-grid-cell", count === 0 ? "" : String(count));
        if (firstIndex === secondIndex) cell.classList.add("rivalry-grid-same");
        else cell.classList.add(firstIndex < secondIndex ? "rivalry-grid-first" : "rivalry-grid-second", firstIndex < secondIndex ? firstColor : secondColor);
        cell.style.setProperty("--strength", String(most === 0 ? 0 : count / most));
        grid.append(cell);
      });
    });
    const cornerOne = result.grid[0][3];
    const cornerTwo = result.grid[3][0];
    sections.push(
      create("h3", "", t("How their places pair up")),
      create(
        "p",
        "hint",
        t("Rows are {first}'s place, columns {second}'s. Darker means more games. Above the diagonal {first} finished higher; below it {second} did.", { first: first.name, second: second.name }),
      ),
      grid,
      create(
        "p",
        "stat-note",
        t("Blowouts (one 1st, the other 4th): {first} {firstCount}, {second} {secondCount}.", { first: first.name, firstCount: cornerOne, second: second.name, secondCount: cornerTwo }),
      ),
    );

    // 4. With and without each other.
    const effectRow = (player: ClubPlayer, other: ClubPlayer, numbers: WithWithout, colorClass: string) => {
      const row = create("div", "rivalry-effect");
      row.append(create("strong", `${colorClass}-text`, player.name));
      if (numbers.apart === null) {
        row.append(create("span", "rating-note", t("No games without {other}", { other: other.name })));
        return row;
      }
      const change = numbers.together - numbers.apart;
      const tone = Math.abs(change) < 0.1 ? "even" : change < 0 ? "ahead" : "behind";
      row.append(
        create(
          "span",
          "",
          t("avg {together} with {other} · {apart} without", { together: placeText(numbers.together), other: other.name, apart: placeText(numbers.apart) }),
        ),
        create(
          "span",
          `versus-edge odds-${tone}`,
          tone === "even" ? t("no change") : change < 0 ? t("{change} places better", { change: Math.abs(change).toFixed(2) }) : t("{change} places worse", { change: change.toFixed(2) }),
        ),
      );
      return row;
    };
    sections.push(
      create("h3", "", t("With and without each other")),
      create("p", "hint", t("Each player's average place in games with the other at the table, against their other games. Lower places are better.")),
      effectRow(first, second, result.first, firstColor),
      effectRow(second, first, result.second, secondColor),
    );
    return sections;
  }

  function renderCompare(semesterData: ClubSemester): void {
    const myId = representativeId(readStorage(MY_PLAYER_KEY));
    // Keep only players in the data shown (after linking), and start with "me" if set.
    compareKeys = compareKeys.map((key) => representativeId(key)!).filter((key, index, keys) => findPlayer(key) && keys.indexOf(key) === index);
    if (compareKeys.length === 0 && myId && findPlayer(myId)) compareKeys = [myId];
    const players = compareKeys.map((key) => findPlayer(key)!);

    const intro = card(
      t("Compare players"),
      create("p", "hint", t("Pick up to {count} players to see every stat side by side, on the same charts, and their records against each other.", { count: MAX_COMPARED })),
      compareChips(players),
    );
    if (players.length < 2) {
      content.replaceChildren(intro, card("", create("p", "hint", players.length === 0 ? t("Pick two or three players to compare.") : t("Add at least one more player."))));
      return;
    }

    const allStats = players.map((player) => playerStats(player.id, semesterData.games));

    // Side by side: one row per stat with each player's value under their name. The best value in a
    // row is filled with that player's color. Stats are grouped, the key ones open.
    const wins = players.map(() => 0);
    const sections: [title: string, ids: string[], open: boolean][] = [
      [t("Results"), ["games", "rating", "upset-rate", "opponent-rating", "average-placement", "points-per-game", "points", "first-rate", "second-rate", "third-rate", "fourth-rate", "top-two-rate"], true],
      [t("Scores"), ["average-score", "bust-rate", "big-win-rate", "nearly-higher"], false],
      [t("Form and steadiness"), ["recent-form", "spread", "score-sd", "points-sd", "streak-without-fourth"], false],
    ];
    const header = () => {
      const row = create("div", "compare-grid-row compare-grid-head");
      row.append(create("span", ""));
      players.forEach((player, index) => row.append(create("span", `compare-grid-name ${SERIES_CLASSES[index]}-text`, player.name)));
      return row;
    };
    const sideBySide = create("div", "compare-sections");
    for (const [title, ids, open] of sections) {
      const grid = create("div", "compare-grid");
      grid.style.setProperty("--players", String(players.length));
      grid.append(header());
      for (const metric of METRICS.filter((candidate) => ids.includes(candidate.id))) {
        const values = allStats.map((stats) => metric.value(stats));
        if (values.some((value) => value === null)) continue;
        const numbers = values as number[];
        // Best = no other player is better; only for stats where a direction is better.
        const best = numbers.map(
          (value) => metric.direction !== "neutral" && numbers.every((other) => !isBetter(metric, other, value)) && numbers.some((other) => isBetter(metric, value, other)),
        );
        best.forEach((isBest, index) => {
          if (isBest) wins[index] += 1;
        });
        const row = create("div", "compare-grid-row");
        row.title = metric.description;
        row.append(create("span", "compare-grid-label", metric.label));
        numbers.forEach((value, index) => {
          const cell = create("span", `compare-grid-value${best[index] ? ` compare-grid-best ${SERIES_CLASSES[index]}-fill` : ""}`, formatMetric(value, metric.format));
          if (best[index]) cell.append(create("span", "visually-hidden", ` (${t("best")})`));
          row.append(cell);
        });
        grid.append(row);
      }
      const section = create("details", "compare-section");
      section.open = open;
      section.append(create("summary", "", title), grid);
      sideBySide.append(section);
    }

    // The scoreboard: one card per player in their color, most stats won first.
    const mostWins = Math.max(...wins);
    const scoreboard = create("div", "compare-scoreboard");
    players.forEach((player, index) => {
      const tile = create("div", `compare-score ${SERIES_CLASSES[index]}-border`);
      const name = playerLink(player.id, player.name);
      name.classList.add("compare-score-name");
      tile.append(name);
      if (wins[index] === mostWins && wins.filter((count) => count === mostWins).length === 1) tile.append(create("span", "compare-score-tag", t("Most wins")));
      tile.append(
        create("span", "compare-score-wins", String(wins[index])),
        create("span", "compare-score-label", t("stats won")),
        create("span", "compare-score-note", t("avg {place} · {points}", { place: placeText(allStats[index].averagePlacement), points: signed(allStats[index].totalPoints) })),
      );
      scoreboard.append(tile);
    });

    const series = players.map((player, index) => ({ name: player.name, colorClass: SERIES_CLASSES[index], stats: allStats[index] }));
    const toTime = (date: string) => Date.parse(`${date}T12:00:00Z`);
    const formatTime = (time: number) => formatDate(new Date(time).toISOString().slice(0, 10));
    const pointsSeries: DatedSeries[] = series.map(({ name, colorClass, stats }) => ({
      name,
      colorClass,
      points: stats.timeline.map((game) => ({ x: toTime(game.date), y: game.runningPoints, tooltip: t("{points} total", { points: signed(game.runningPoints) }) })),
    }));
    const formSeries: DatedSeries[] = series.map(({ name, colorClass, stats }) => ({
      name,
      colorClass,
      points: stats.timeline.map((game, index) => ({
        x: toTime(game.date),
        y: stats.rollingPlacement[index],
        tooltip: t("{place} over last {count}", { place: placeText(stats.rollingPlacement[index]), count: Math.min(index + 1, RECENT_GAMES) }),
      })),
    }));
    const names = players.map((player) => player.name).join(", ");

    content.replaceChildren(
      intro,
      card(t("Scoreboard"), create("p", "hint", t("How many stats each player is best in, among those where higher or lower is clearly better.")), scoreboard),
      card(
        t("Side by side"),
        create("p", "hint", t("The best value in each row is filled with that player's color. “Std. dev.” rows measure consistency: lower means steadier.")),
        sideBySide,
      ),
      comparePiesCard(series),
      card(
        t("Club points over the semester"),
        create("p", "hint", t("Running totals by date. Hover or touch to compare them on any day.")),
        datedLineChart({
          series: pointsSeries,
          formatDate: formatTime,
          ariaLabel: t("Club points over time: {players}", { players: series.map(({ name, stats }) => `${name} ${signed(stats.totalPoints)}`).join(t(", ")) }),
        }),
      ),
      card(
        t("Form over time"),
        create("p", "hint", t("Average placement over each player's previous {count} games. Higher on the chart is better.", { count: RECENT_GAMES })),
        datedLineChart({
          series: formSeries,
          formatDate: formatTime,
          domain: [1, 4],
          invert: true,
          ticks: [1, 2, 3, 4],
          formatTick: (value) => t(PLACE_NAMES[value - 1]),
          reference: 2.5,
          ariaLabel: t("Form over time for {names}", { names }),
        }),
      ),
      pairwiseCard(players, semesterData),
    );
  }

  /** Bin-edge labels: shorter than full values so they fit under narrow bars. */
  function formatEdge(value: number, format: MetricFormat): string {
    switch (format) {
      case "percent":
        return `${Number((value * 100).toFixed(1))}%`;
      case "score":
        return value === 0 ? "0" : `${Number((value / 1000).toFixed(1))}k`;
      case "points":
        return `${value > 0 ? "+" : ""}${Number(value.toFixed(1))}`;
      case "points-plain":
        return String(Number(value.toFixed(1)));
      case "placement":
      case "spread":
        return String(Math.round(value * 100) / 100);
      case "count":
      case "rating":
        return String(Math.round(value));
    }
  }

  /** One stat's histogram. `marked` is the player to point out; `who` is "You" or their name. */
  function distributionCard(metric: Metric, rows: PlayerRow[], marked: PlayerRow | undefined, who: string): HTMLElement {
    const entries = rows
      .map((row) => ({ label: row.name, value: metric.value(row.stats) }))
      .filter((entry): entry is { label: string; value: number } => entry.value !== null);
    if (entries.length === 0) {
      return card(metric.label, create("p", "hint", t("Nobody qualifies with this filter.")));
    }
    const values = entries.map((entry) => entry.value);
    const middle = median(values);
    const markedValue = marked ? metric.value(marked.stats) : null;
    const summary = t("{count} players · median {median} · range {low} to {high}", {
      count: entries.length,
      median: formatMetric(middle, metric.format),
      low: formatMetric(Math.min(...values), metric.format),
      high: formatMetric(Math.max(...values), metric.format),
    });
    const chips = create("div", "distribution-chips");
    for (const [label, value] of [
      [t("Players"), String(entries.length)],
      [t("Median"), formatMetric(middle, metric.format)],
      [t("Range"), `${formatMetric(Math.min(...values), metric.format)} – ${formatMetric(Math.max(...values), metric.format)}`],
    ]) {
      const chip = create("span", "distribution-chip");
      chip.append(create("span", "distribution-chip-label", label), create("strong", "", value));
      chips.append(chip);
    }
    const parts: (HTMLElement | string)[] = [create("p", "hint", metric.description), chips];
    if (marked && markedValue !== null) {
      const others = rows
        .filter((row) => row.key !== marked.key)
        .map((row) => metric.value(row.stats))
        .filter((value): value is number => value !== null);
      const better = shareBetterThan(metric, markedValue, others);
      const you = create("div", "distribution-you");
      you.append(create("span", "distribution-you-value", t("{who}: {value}", { who, value: formatMetric(markedValue, metric.format) })));
      if (better !== null) {
        // Where they sit among these players, on the same red-to-green meter as At a glance.
        const meter = create("div", "glance-meter");
        const pin = create("span", "glance-meter-marker");
        pin.style.left = `${Math.round(better * 100)}%`;
        meter.append(create("span", "glance-meter-middle"), pin);
        meter.setAttribute("role", "img");
        meter.setAttribute("aria-label", t("Better than {percent}% of regulars", { percent: Math.round(better * 100) }));
        you.append(meter, create("span", "distribution-you-note", t("Better than {percent}% of these players", { percent: Math.round(better * 100) })));
      }
      parts.push(you);
    }
    parts.push(
      histogramChart({
        bins: histogram(entries),
        formatEdge: (value) => formatEdge(value, metric.format),
        noun: t("player"),
        listItems: true,
        marker: marked && markedValue !== null ? { value: markedValue, label: `${who} ${formatMetric(markedValue, metric.format)}` } : undefined,
        references: [middle],
        better: metric.direction === "neutral" ? undefined : metric.direction,
        // Columns on the better side of the club are green, the worse side red.
        toneOf:
          metric.direction === "neutral"
            ? undefined
            : (from, to) => Math.round(1 + (1 - (shareBetterThan(metric, (from + to) / 2, values) ?? 0.5)) * 6),
        ariaLabel: t("Distribution of {stat}: {summary}", { stat: metric.label, summary }),
      }),
    );
    return card(metric.label, ...parts);
  }

  function clubScoresCard(semesterData: ClubSemester, rows: PlayerRow[], marked: PlayerRow | undefined, who: string, isMe: boolean): HTMLElement {
    // Only results from players who meet the games filter.
    const counted = new Set(rows.map((row) => row.key));
    const scores = semesterData.games.flatMap((game) =>
      game.seats.filter((seat) => counted.has(seatKey(seat))).map((seat) => ({ label: seat.name, value: seat.score })),
    );
    if (scores.length === 0) {
      return card(t("Every final score in the club"), create("p", "hint", t("Nobody qualifies with this filter.")));
    }
    const values = scores.map((entry) => entry.value);
    const startingScore = 25000;
    const aboveStart = values.filter((value) => value > startingScore).length / values.length;
    return card(
      t("Every final score in the club"),
      create(
        "p",
        "hint",
        t(
          "All {count} final scores by players with at least {minimum} games, in {width}-point ranges. The dashed line is the 25,000 starting score; {percent} of results finished above it, and the median final score is {median}.",
          { count: thousands(values.length), minimum: minGames, width: thousands(SCORE_BIN_WIDTH), percent: percent(aboveStart), median: thousands(median(values)) },
        ),
      ),
      histogramChart({
        bins: histogram(scores, 10, SCORE_BIN_WIDTH),
        formatEdge: (value) => formatEdge(value, "score"),
        noun: t("result"),
        listItems: false,
        marker: marked ? { value: marked.stats.averageScore, label: isMe ? t("Your avg {score}", { score: thousands(marked.stats.averageScore) }) : t("{name}'s avg {score}", { name: who, score: thousands(marked.stats.averageScore) }) } : undefined,
        references: [startingScore],
        ariaLabel: t("Distribution of all final scores; {percent} above 25,000", { percent: percent(aboveStart) }),
      }),
    );
  }

  function renderDistributions(semesterData: ClubSemester): void {
    const myId = representativeId(readStorage(MY_PLAYER_KEY));
    const everyone = rowsFor(semesterData);
    const rows = everyone.filter((row) => row.stats.games >= minGames);
    const markedId = representativeId(distributionPlayerId) ?? myId;
    const chosen = everyone.find((row) => row.key === markedId);
    // Only players who meet the filter are marked, so nothing below the minimum appears on the charts.
    const marked = chosen && chosen.stats.games >= minGames ? chosen : undefined;
    const isMe = chosen !== undefined && chosen.key === myId;
    const who = isMe ? t("You") : (chosen?.name ?? "");
    const metrics = DISTRIBUTION_METRIC_IDS.map(findMetric);

    const statSelect = create("select");
    statSelect.setAttribute("aria-label", t("Stat to show"));
    for (const [value, label] of [["all", t("All stats")], ...metrics.map((metric) => [metric.id, metric.label]), ["scores", t("Every final score")]]) {
      const option = create("option", "", label);
      option.value = value;
      option.selected = value === distributionMetricId;
      statSelect.append(option);
    }
    statSelect.addEventListener("change", () => {
      distributionMetricId = statSelect.value;
      render();
    });
    const statRow = create("label", "fu-row");
    statRow.append(create("span", "", t("Show")), statSelect);

    const playerRow = create("div", "club-control-row distribution-player");
    playerRow.append(
      create("span", "choice-label", t("Show player")),
      playerPicker({
        players: pickerPlayers(),
        label: t("Player to show on the charts"),
        placeholder: t("Pick any player"),
        initialText: chosen?.name,
        onSelect: (player) => {
          distributionPlayerId = player.id;
          render();
        },
      }),
    );
    if (chosen && !isMe && myId) {
      const backToMe = create("button", "", t("Show me"));
      backToMe.type = "button";
      backToMe.addEventListener("click", () => {
        distributionPlayerId = null;
        render();
      });
      playerRow.append(backToMe);
    }

    const notes: string[] = [];
    if (!chosen) notes.push(t("Pick a player above, or set “This is me” on your player page, to see where someone falls on each chart."));
    else if (!marked && isMe) {
      notes.push(t("You have only {games} game(s), fewer than the {minimum} needed, so you aren't shown. Lower the minimum to include yourself.", { games: chosen.stats.games, minimum: minGames }));
    } else if (!marked) {
      notes.push(t("{name} has only {games} game(s), fewer than the {minimum} needed, so they aren't shown. Lower the minimum to include them.", { name: who, games: chosen.stats.games, minimum: minGames }));
    }

    const showAll = distributionMetricId === "all";
    const shownMetrics = metrics.filter((metric) => showAll || metric.id === distributionMetricId);
    const cards = shownMetrics.map((metric) => distributionCard(metric, rows, marked, who));
    if (showAll || distributionMetricId === "scores") cards.push(clubScoresCard(semesterData, rows, marked, who, isMe));

    content.replaceChildren(
      card(
        t("Distributions"),
        create(
          "p",
          "hint",
          t("How the whole club is spread out on each stat. Each bar is a range of values and its height is how many players fall in it. Green bars are the better side of the club, red the worse side. The chosen player's range is outlined with a line at their exact value, and the dashed line is the club median. Hover or touch a bar to see who's in it."),
        ),
        playerRow,
        statRow,
        minGamesFilter(),
        ...notes.map((note) => create("p", "stat-note", note)),
      ),
      ...cards,
    );
  }

  // ---- Game lists ----

  /** One game as two lines: date, place, score, and points; then the rest of the table. */
  function gameRow(result: { date: string; place: number; score: number; points: number }, others: { name: string; score: number }[], who?: { key: string; name: string }): HTMLElement {
    const item = create("li", "game-row");
    const top = create("div", "game-row-top");
    top.append(create("span", `place-badge place-${result.place}`, String(result.place)));
    if (who) top.append(playerLink(who.key, who.name));
    top.append(
      create("span", "game-row-date", formatDate(result.date)),
      create("span", "game-row-score", thousands(result.score)),
      create("span", result.points >= 0 ? "game-row-points gain" : "game-row-points loss", signed(result.points)),
    );
    const table = create("div", "game-row-table", others.map((other) => `${other.name} ${thousands(other.score)}`).join(" · "));
    item.append(top, table);
    return item;
  }

  function resultList(results: GameResult[]): HTMLElement {
    const list = create("ol", "game-list");
    list.append(...results.map((result) => gameRow(result, result.table.filter((seat) => seat.key !== result.key), result)));
    return list;
  }

  /** Every game the player played, newest first, filterable by place. */
  function gameHistoryCard(stats: PlayerStats): HTMLElement {
    const section = card(t("Game history"));
    const body = create("div");
    section.append(body);
    const draw = () => {
      const filters = create("div", "target-buttons");
      filters.setAttribute("role", "group");
      filters.setAttribute("aria-label", t("Show games finished in"));
      const choices: [number | null, string][] = [[null, t("All")], [1, t("1st")], [2, t("2nd")], [3, t("3rd")], [4, t("4th")]];
      for (const [place, label] of choices) {
        const count = place === null ? stats.games : stats.placementCounts[place - 1];
        const button = create("button", "target-button", `${label} (${count})`);
        button.type = "button";
        button.setAttribute("aria-pressed", String(historyPlace === place));
        button.addEventListener("click", () => {
          historyPlace = place;
          historyShown = HISTORY_PAGE;
          draw();
        });
        filters.append(button);
      }
      const games = [...stats.timeline].reverse().filter((game) => historyPlace === null || game.place === historyPlace);
      const list = create("ol", "game-list");
      list.append(...games.slice(0, historyShown).map((game) => gameRow(game, game.opponents)));
      const parts: HTMLElement[] = [
        create("p", "hint", t("Every game, newest first: place, final score, club points, and who else was at the table. Choose a place to show only those games.")),
        filters,
        games.length === 0 ? create("p", "hint", t("No games here.")) : list,
      ];
      if (games.length > historyShown) {
        const more = create("button", "reset", t("Show {count} more ({left} left)", { count: Math.min(HISTORY_PAGE, games.length - historyShown), left: games.length - historyShown }));
        more.type = "button";
        more.addEventListener("click", () => {
          historyShown += HISTORY_PAGE;
          draw();
        });
        parts.push(more);
      }
      body.replaceChildren(...parts);
    };
    draw();
    return section;
  }

  function bestWorstCard(player: ClubPlayer, semesterData: ClubSemester): HTMLElement {
    const results = allResults(semesterData.games).filter((result) => result.key === player.id);
    return card(
      t("Best and worst games"),
      create("p", "hint", t("By club points. See Records for the whole club.")),
      create("h3", "", t("Best 5")),
      resultList(topResults(results, "points", true, 5)),
      create("h3", "", t("Worst 5")),
      resultList(topResults(results, "points", false, 5)),
    );
  }

  /** Where the player places better or worse than their own average, with tips for the weak spots. */
  /** Longer text folded away under a short summary, so the card reads at a glance. */
  function folded(summary: string, ...parts: HTMLElement[]): HTMLElement {
    const details = create("details", "insight-more");
    details.append(create("summary", "", summary), ...parts);
    return details;
  }

  /**
   * A slim 1st-to-4th track with the player's usual average (grey ring) and their average in one
   * situation (a dot, green when better, orange when worse), joined by a bar the size of the gap.
   */
  function placementTrack(usual: number, here: number): HTMLElement {
    const at = (placement: number) => `${((Math.min(4, Math.max(1, placement)) - 1) / 3) * 100}%`;
    const track = create("span", "advice-track");
    const gap = create("span", "advice-gap");
    gap.style.left = at(Math.min(usual, here));
    gap.style.width = `calc(${at(Math.max(usual, here))} - ${at(Math.min(usual, here))})`;
    const usualDot = create("span", "advice-dot advice-usual");
    usualDot.style.left = at(usual);
    const hereDot = create("span", "advice-dot advice-here");
    hereDot.style.left = at(here);
    track.append(gap, usualDot, hereDot);
    return track;
  }

  function adviceCard(player: ClubPlayer, semesterData: ClubSemester): HTMLElement {
    const advice = playerAdvice(player.id, semesterData.games);
    // One line per situation; tap it for the numbers, why, and a tip.
    const row = (item: AdviceItem, kind: "strength" | "weakness") => {
      const details = create("details", `advice-row advice-${kind} advice-${item.luck.verdict}`);
      const summary = create("summary", "advice-summary");
      summary.setAttribute("aria-label", `${item.text} ${LUCK_LABELS[item.luck.verdict]}`);
      summary.append(
        create("span", "advice-situation", item.situation),
        placementTrack(advice.overall, item.averagePlacement),
        create("span", `luck-tag luck-tag-${item.luck.verdict}`, LUCK_TAGS[item.luck.verdict]),
      );
      details.append(
        summary,
        create("p", "advice-numbers", t("{here} here · {usual} usually · {count} games", { here: placeText(item.averagePlacement), usual: placeText(advice.overall), count: item.games })),
        create("p", `luck-note luck-${item.luck.verdict}`, item.luck.text),
        ...(item.tip ? [create("p", "insight-tip", t("Tip: {tip}", { tip: item.tip }))] : []),
      );
      return details;
    };
    const axis = create("div", "advice-axis");
    axis.setAttribute("aria-hidden", "true");
    const ticks = create("span", "advice-ticks");
    ticks.append(...PLACE_NAMES.map((name) => create("span", "", t(name))));
    axis.append(create("span", ""), ticks, create("span", ""));

    const parts: HTMLElement[] = [
      create("p", "hint", t("Where {name} places better (green) or worse (orange) than usual (○ {overall}). Tap a row for details.", { name: player.name, overall: placeText(advice.overall) })),
    ];
    if (advice.stronger.length === 0 && advice.weaker.length === 0) {
      parts.push(create("p", "stat-note", t("Nothing stands out yet: results are about the same in every situation.")));
    } else {
      parts.push(axis);
      if (advice.stronger.length > 0) parts.push(create("h3", "advice-group", t("Stronger when…")), ...advice.stronger.map((item) => row(item, "strength")));
      if (advice.weaker.length > 0) parts.push(create("h3", "advice-group", t("Weaker when…")), ...advice.weaker.map((item) => row(item, "weakness")));
    }
    return card(t("Advice"), ...parts);
  }

  /** Opponents the player does better and worse with, how those opponents play, and what to do. */
  function whoToPlayWithCard(player: ClubPlayer, semesterData: ClubSemester): HTMLElement {
    const advice = opponentAdvice(player.id, semesterData.games);
    const list = (notes: OpponentNote[], kind: "strength" | "weakness") => {
      const items = create("ul", "insights");
      for (const note of notes) {
        const item = create("li", `insight insight-${kind}`);
        const name = playerLink(note.key, note.name);
        item.append(
          name,
          create("p", "insight-text", note.text),
          create("p", `luck-note luck-${note.luck.verdict}`, note.luck.text),
          create("p", "insight-tip", t("Tip: {tip}", { tip: note.tip })),
        );
        items.append(item);
      }
      return items;
    };
    const parts: HTMLElement[] = [
      create("p", "hint", t("Regular opponents ({count}+ games together) that {name} places noticeably better or worse with, how those opponents play in your games together, and what to do about it.", { count: MIN_GAMES_TOGETHER, name: player.name })),
    ];
    if (advice.playWith.length === 0 && advice.watchOut.length === 0) {
      parts.push(create("p", "stat-note", t("No regular opponent stands out yet: results are about the same whoever is at the table.")));
    }
    if (advice.playWith.length > 0) parts.push(create("h3", "", t("Good tables for you")), list(advice.playWith, "strength"));
    if (advice.watchOut.length > 0) parts.push(create("h3", "", t("Watch out for")), list(advice.watchOut, "weakness"));
    return card(t("Who to play with"), ...parts);
  }

  function deeperAnalysisCard(stats: PlayerStats): HTMLElement {
    const analysis = analyzePlayer(stats);
    const net = analysis.pointsByPlace.reduce((sum, value) => sum + value, 0);
    const afterText = (after: { games: number; averagePlacement: number } | null) =>
      after === null ? "—" : t("{place} ({games} games)", { place: placeText(after.averagePlacement), games: after.games });
    const tiltNote =
      analysis.afterFourth && analysis.afterFourth.games >= 5
        ? analysis.afterFourth.averagePlacement - stats.averagePlacement >= 0.25
          ? t("After a 4th, the next game tends to go worse than usual. Taking a short break, or playing a little safer for a game, may help.")
          : analysis.afterFourth.averagePlacement - stats.averagePlacement <= -0.25
            ? t("Bounces back well: the game after a 4th tends to go better than usual.")
            : t("A 4th doesn't change much about the next game.")
        : t("Not enough games after a 4th to tell yet.");
    return card(
      t("Deeper analysis"),
      create("h3", "", t("Where the club points come from")),
      create(
        "p",
        "hint",
        t(
          "Club points added up by finishing place. They net out to {net}. If every 4th place had been a 3rd instead, that would be {cost} more points (each 4th costs 20 more than a 3rd in placement points).",
          { net: signed(net), cost: thousands(analysis.costOfFourths) },
        ),
      ),
      table(
        [t("Place"), t("Games"), t("Club points"), t("Per game")],
        analysis.pointsByPlace.map((points, index) => [
          t(PLACE_NAMES[index]),
          String(stats.placementCounts[index]),
          signed(points),
          stats.placementCounts[index] > 0 ? signed(points / stats.placementCounts[index]) : "—",
        ]),
      ),
      create("h3", "", t("Right after a 1st or a 4th")),
      create("p", "hint", t("Average placement in the next game, compared with {place} overall.", { place: placeText(stats.averagePlacement) })),
      tiles(statTile(t("After a 1st"), afterText(analysis.afterFirst)), statTile(t("After a 4th"), afterText(analysis.afterFourth))),
      create("p", "distribution-you", tiltNote),
      create("h3", "", t("Margins")),
      tiles(
        statTile(t("Average lead when 1st"), analysis.winningMargin === null ? "—" : thousands(analysis.winningMargin), t("Points ahead of 2nd")),
        statTile(t("Average gap when 4th"), analysis.losingMargin === null ? "—" : thousands(analysis.losingMargin), t("Points behind 3rd")),
      ),
    );
  }

  // ---- Records ----

  function renderRecords(semesterData: ClubSemester): void {
    const counted = new Set(rowsFor(semesterData).filter((row) => row.stats.games >= minGames).map((row) => row.key));
    const results = allResults(semesterData.games).filter((result) => counted.has(result.key));
    // The record itself gets a big tile; the runners-up follow as a list.
    const section = (title: string, hint: string, measure: RecordMeasure, best: boolean) => {
      const top = topResults(results, measure, best, RECORDS_SHOWN);
      if (top.length === 0) return card(title, create("p", "hint", hint), create("p", "hint", t("Nobody qualifies yet.")));
      const [record, ...rest] = top;
      const hero = create("div", `record-hero ${best ? "record-best" : "record-worst"}`);
      const who = create("div", "record-who");
      who.append(playerLink(record.key, record.name), create("span", "record-date", `${formatDate(record.date)} · ${t(PLACE_NAMES[record.place - 1])}`));
      hero.append(
        create("span", "record-value", measure === "points" ? signed(record.points) : thousands(record.score)),
        create("span", "record-unit", measure === "points" ? t("club points") : t("final score")),
        who,
      );
      return card(title, create("p", "hint", hint), hero, resultList(rest));
    };
    content.replaceChildren(
      card(
        t("Records"),
        create("p", "hint", t("The best and worst single games in {period}, by players with at least {minimum} games. Tap a name to open that player.", { period: periodName(semesterData), minimum: minGames })),
        minGamesFilter(),
      ),
      section(t("Best games"), t("Most club points in one game."), "points", true),
      section(t("Worst games"), t("Fewest club points in one game."), "points", false),
      section(t("Highest final scores"), t("Most points on the table at the end of a game."), "score", true),
      section(t("Lowest final scores"), t("Fewest points on the table at the end of a game."), "score", false),
    );
  }

  // ---- Highlights ----

  function periodLabel(period: string, kind: PeriodKind): string {
    if (kind === "month") {
      const [year, month] = period.split("-").map(Number);
      return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(dateLocale(), {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });
    }
    const [year, month, day] = period.split("-").map(Number);
    const end = new Date(Date.UTC(year, month - 1, day + 6)).toISOString().slice(0, 10);
    return t("Week of {start} – {end}", { start: formatDate(period), end: formatDate(end) });
  }

  /** Everyone's club points for a period as bars from a middle line: gains right (green), losses left (red). */
  function pointsBars(players: PlayerPeriod[], myId: string | null): HTMLElement {
    const sorted = [...players].sort((first, second) => second.points - first.points);
    const largest = Math.max(1, ...sorted.map((player) => Math.abs(player.points)));
    const list = create("div", "points-bars");
    for (const player of sorted) {
      const row = create("div", `points-bar-row${player.key === myId ? " leader-me" : ""}`);
      const track = create("div", "glance-bar-track");
      const fill = create("span", `glance-bar-fill ${player.points >= 0 ? "glance-bar-better" : "glance-bar-worse"}`);
      fill.style.width = `${Math.max(1, (Math.abs(player.points) / largest) * 50)}%`;
      track.append(create("span", "glance-bar-middle"), fill);
      const who = create("div", "points-bar-who");
      who.append(
        playerLink(player.key, player.name),
        create("span", "points-bar-note", t("{games} games · avg {place} · {firsts} 1st", { games: player.games, place: placeText(player.averagePlacement), firsts: player.firsts })),
      );
      row.append(who, track, create("span", `points-bar-value ${player.points >= 0 ? "gain" : "loss"}`, signed(player.points)));
      list.append(row);
    }
    return list;
  }

  function standoutTile(label: string, player: PlayerPeriod | null, value: (player: PlayerPeriod) => string): HTMLElement {
    const tile = create("div", "stat-tile");
    tile.append(create("span", "stat-label", label));
    if (!player) {
      tile.append(create("span", "stat-value", "—"));
      return tile;
    }
    const name = playerLink(player.key, player.name);
    name.classList.add("standout-name");
    tile.classList.add("standout");
    tile.append(create("span", "standout-value", value(player)), name);
    return tile;
  }

  function renderHighlights(semesterData: ClubSemester): void {
    const periods = periodsWithGames(semesterData.games, periodKind);
    if (!selectedPeriod || !periods.includes(selectedPeriod)) selectedPeriod = periods[0] ?? null;

    const kindButtons = create("div", "target-buttons");
    kindButtons.setAttribute("role", "group");
    kindButtons.setAttribute("aria-label", t("Highlights for a"));
    for (const [kind, label] of [["week", t("Week")], ["month", t("Month")]] as [PeriodKind, string][]) {
      const button = create("button", "target-button", label);
      button.type = "button";
      button.setAttribute("aria-pressed", String(periodKind === kind));
      button.addEventListener("click", () => {
        periodKind = kind;
        selectedPeriod = null;
        render();
      });
      kindButtons.append(button);
    }
    const periodSelect = create("select");
    periodSelect.setAttribute("aria-label", periodKind === "week" ? t("Week") : t("Month"));
    for (const period of periods) {
      const option = create("option", "", periodLabel(period, periodKind));
      option.value = period;
      option.selected = period === selectedPeriod;
      periodSelect.append(option);
    }
    periodSelect.addEventListener("change", () => {
      selectedPeriod = periodSelect.value;
      render();
    });
    const controls = create("div", "club-control-row highlight-controls");
    controls.append(kindButtons, periodSelect);
    const intro = card(t("Highlights"), create("p", "hint", t("What stood out in a week or month. Weeks run Monday to Sunday.")), controls);
    if (!selectedPeriod) {
      content.replaceChildren(intro, card("", create("p", "hint", t("No games yet."))));
      return;
    }

    const minimum = HIGHLIGHT_MIN_GAMES[periodKind];
    const highlights = periodHighlights(semesterData.games, periodKind, selectedPeriod, minimum);
    const myId = representativeId(readStorage(MY_PLAYER_KEY));
    const me = highlights.table.find((player) => player.key === myId);
    const gameTile = (label: string, result: GameResult | null) => {
      const tile = create("div", "stat-tile");
      tile.append(create("span", "stat-label", label));
      if (!result) {
        tile.append(create("span", "stat-value", "—"));
        return tile;
      }
      const name = playerLink(result.key, result.name);
      name.classList.add("standout-name");
      tile.classList.add("standout", result.points >= 0 ? "standout-good" : "standout-bad");
      tile.append(
        create("span", "standout-value", signed(result.points)),
        name,
        create("span", "stat-note", t("{place} with {score} on {date}", { place: t(PLACE_NAMES[result.place - 1]), score: thousands(result.score), date: formatDate(result.date) })),
      );
      return tile;
    };

    const sections: HTMLElement[] = [
      intro,
      card(
        periodLabel(selectedPeriod, periodKind),
        tiles(statTile(t("Games played"), String(highlights.games)), statTile(t("Players"), String(highlights.players))),
        create("h3", "", t("Standouts")),
        tiles(
          standoutTile(t("Most active"), highlights.mostGames, (player) => t("{count} games", { count: player.games })),
          standoutTile(t("Best average placement ({minimum}+ games)", { minimum }), highlights.bestAverage, (player) =>
            t("{value} over {games} games", { value: placeText(player.averagePlacement), games: player.games }),
          ),
          standoutTile(t("Most club points"), highlights.mostPoints, (player) => t("{value} over {games} games", { value: signed(player.points), games: player.games })),
          standoutTile(t("Most 1st places"), highlights.mostFirsts, (player) => t("{firsts} of {games} games", { firsts: player.firsts, games: player.games })),
          gameTile(t("Biggest game"), highlights.biggestGame),
          gameTile(t("Toughest game"), highlights.toughestGame),
        ),
      ),
    ];
    if (me) {
      sections.push(
        card(
          periodKind === "week" ? t("You this week") : t("You this month"),
          tiles(
            statTile(t("Games"), String(me.games)),
            statTile(t("Average placement"), placeText(me.averagePlacement)),
            statTile(t("Club points"), signed(me.points)),
            statTile(t("1st places"), String(me.firsts)),
          ),
        ),
      );
    }
    sections.push(
      card(
        periodKind === "week" ? t("Everyone this week") : t("Everyone this month"),
        create("p", "hint", t("Club points this period: green bars to the right are gains, red bars to the left are losses.")),
        pointsBars(highlights.table, myId),
      ),
    );
    content.replaceChildren(...sections);
  }

  function renderRules(): void {
    const original = create("details", "rules-original");
    original.append(create("summary", "", t("Original rules (Chinese)")), create("pre", "", CLUB_RULES_ORIGINAL));
    // The essentials at a glance, before the full lists.
    const facts = create("div", "rule-facts");
    for (const [icon, text] of [
      ["📅", t("Fridays 6 pm")],
      ["📍", t("Illini Union basement")],
      ["🀄", t("Hanchan from 25,000")],
      ["🔴", t("Three red fives")],
      ["🚫", t("No gambling")],
    ]) {
      const fact = create("div", "rule-fact");
      fact.append(create("span", "rule-fact-icon", icon), create("span", "", text));
      facts.append(fact);
    }
    // Scoring as a picture: placement points for 1st to 4th, and the formula.
    const uma = create("div", "rule-uma");
    ["+45", "+5", "−15", "−35"].forEach((points, index) => {
      const chip = create("div", `rule-uma-chip place-chip-${index + 1}`);
      chip.append(create("span", "rule-uma-place", t(PLACE_NAMES[index])), create("strong", "", points));
      uma.append(chip);
    });
    const scoring = create("div", "rule-scoring");
    scoring.append(create("p", "rule-formula", t("Club points = final score ÷ 1000 − 25 + placement points")), uma);
    content.replaceChildren(
      card(
        t("UIUC Riichi club rules"),
        create("p", "hint", t("Translated from the club's rules post. These are the defaults; a table can change a rule only if all four players agree.")),
        facts,
      ),
      ...CLUB_RULE_SECTIONS.map((section) => {
        const list = create("ul", "rule-list");
        list.append(...section.rules.map((rule) => create("li", "", rule)));
        return card(section.title, ...(section.title === t("Scoring") ? [scoring] : []), list);
      }),
      card(t("Original text"), original),
    );
  }

  function render(): void {
    if (!data) return;
    renderSearch();
    for (const button of viewButtons.querySelectorAll<HTMLButtonElement>("button")) {
      button.setAttribute("aria-pressed", String(button.dataset.view === view));
    }
    const player = findPlayer(selectedPlayerId);
    if (player) {
      renderPlayer(data, player); // Player pages include the guide near the top.
      return;
    }
    if (view === "leaderboards") renderLeaderboards(data);
    else if (view === "players") renderAllPlayers(data);
    else if (view === "distributions") renderDistributions(data);
    else if (view === "compare") renderCompare(data);
    else if (view === "records") renderRecords(data);
    else if (view === "highlights") renderHighlights(data);
    else if (view === "rules") renderRules();
    else renderOverview(data);
    if (view !== "rules") content.append(statGuideCard());
  }

  async function load(semester: string): Promise<void> {
    content.replaceChildren(create("p", "hint", t("Loading {semester}…", { semester })));
    try {
      importedData = await loadSemester(semester);
    } catch (error) {
      importedData = data = null;
      content.replaceChildren(card(t("Couldn't load club data"), create("p", "", String(error))));
      return;
    }
    const imported = new Date(importedData.importedAt).toLocaleString(dateLocale(), { dateStyle: "medium", timeStyle: "short" });
    importedNote.textContent = t("Ranked games from the club site, downloaded {time}.", { time: imported });
    applyLinks();
  }

  void load(semesters[0]);
  return {
    players: () => (data?.players ?? []).map((player) => ({ id: player.id, name: player.name })),
    openPlayer: (id) => showPlayer(id),
  };
}
