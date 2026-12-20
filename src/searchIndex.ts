/**
 * Everything the site search can find, and how to get there. Getting there presses the same
 * buttons a person would (section tabs, My games views, calculator tools, Club stats views), so a
 * search lands exactly where tapping through would.
 */
import type { ClubSearchHooks } from "./club/clubTab";
import { CLUB_RULE_SECTIONS } from "./club/clubRules";
import { searchKeys } from "./club/nameSearch";
import { STAT_GUIDE } from "./club/statGuide";
import { language, t } from "./i18n";
import type { SearchEntry } from "./siteSearch";
import { yakuList } from "./yaku";
import { referenceYaku } from "./yakuReference";
import { YAKU_DESCRIPTIONS, YAKU_NAMES } from "./yakuText";

const press = (selector: string) => document.querySelector<HTMLElement>(selector)?.click();

/** Brings an element into view and highlights it briefly, so it's clear what the search found. */
function reveal(element: Element | null | undefined): void {
  if (!(element instanceof HTMLElement)) return;
  element.scrollIntoView({ block: "center" });
  element.classList.add("search-flash");
  window.setTimeout(() => element.classList.remove("search-flash"), 1600);
}

const goSection = (section: "club" | "games") => press(`[data-tab="${section}"]`);
const goGames = (view: string) => {
  goSection("games");
  press(`[data-games-view="${view}"]`);
};
const goTool = (tool: string) => {
  goGames("calculator");
  press(`[data-tool="${tool}"]`);
};
const goClub = (view: string) => {
  goSection("club");
  press(`.club-views [data-view="${view}"]`);
};
const top = () => window.scrollTo({ top: 0 });

interface PageSpec {
  id: string;
  title: string;
  english: string;
  where: string;
  aliases: string[];
  open: () => void;
}

function pages(): PageSpec[] {
  const club = t("Club stats");
  const games = t("My games");
  const calculator = `${games} › ${t("Score calculator")}`;
  const clubPage = (view: string, title: string, english: string, aliases: string[]): PageSpec => ({
    id: `club-${view}`,
    title,
    english,
    where: club,
    aliases,
    open: () => {
      goClub(view);
      top();
    },
  });
  return [
    clubPage("overview", t("Club overview"), "Club overview", ["club", "stats", "home", "most active players", "who plays together"]),
    clubPage("leaderboards", t("Leaderboards"), "Leaderboards", ["ranking", "rank", "top players", "best players"]),
    clubPage("players", t("All players"), "All players", ["player table", "sort players"]),
    clubPage("distributions", t("Distributions"), "Distributions", ["histogram", "spread", "charts"]),
    clubPage("compare", t("Compare"), "Compare", ["compare players", "versus", "vs", "head to head"]),
    clubPage("records", t("Records"), "Records", ["best games", "worst games", "highest score", "lowest score"]),
    clubPage("highlights", t("Highlights"), "Highlights", ["week", "month", "weekly", "monthly"]),
    clubPage("rules", t("Club rules"), "Club rules", ["rules", "penalties", "chonbo", "scoring rules"]),
    {
      id: "games-live",
      title: t("Live game"),
      english: "Live game",
      where: games,
      aliases: ["live score tracker", "track a game", "what it takes", "discord result"],
      open: () => {
        goGames("live");
        top();
      },
    },
    {
      id: "games-log",
      title: t("Logged games"),
      english: "Logged games",
      where: games,
      aliases: ["log", "history", "my stats", "journal", "backup", "export", "import", "hand by hand", "progression"],
      open: () => {
        goGames("log");
        top();
      },
    },
    {
      id: "tool-tiles",
      title: t("From tiles"),
      english: "From tiles",
      where: calculator,
      aliases: ["score calculator", "calculator", "points", "han", "hand value", "count score"],
      open: () => {
        goTool("tiles");
        top();
      },
    },
    {
      id: "tool-manual",
      title: t("From yaku"),
      english: "From yaku",
      where: calculator,
      aliases: ["manual calculator", "han and fu", "pick yaku"],
      open: () => {
        goTool("manual");
        top();
      },
    },
    {
      id: "tool-chart",
      title: t("Score chart"),
      english: "Score chart",
      where: calculator,
      aliases: ["points table", "mangan", "haneman", "baiman", "sanbaiman", "yakuman points"],
      open: () => {
        goTool("chart");
        top();
      },
    },
    {
      id: "tool-yaku",
      title: t("Yaku list"),
      english: "Yaku list",
      where: calculator,
      aliases: ["yaku", "hands", "all yaku", "yakuman"],
      open: () => {
        goTool("yaku");
        top();
      },
    },
    {
      id: "games-waits",
      title: t("Winning tiles"),
      english: "Winning tiles",
      where: games,
      aliases: ["waits", "wait", "machi", "tenpai", "what wins"],
      open: () => {
        goGames("waits");
        top();
      },
    },
    {
      id: "games-fuquiz",
      title: t("Fu quiz"),
      english: "Fu quiz",
      where: games,
      aliases: ["fu", "quiz", "practice fu", "count fu"],
      open: () => {
        goGames("fuquiz");
        top();
      },
    },
    {
      id: "games-fuguide",
      title: t("How to count fu"),
      english: "How to count fu",
      where: `${games} › ${t("Fu quiz")}`,
      aliases: ["fu guide", "fu rules", "fu table", "triplet fu"],
      open: () => {
        goGames("fuquiz");
        const guide = document.querySelector<HTMLDetailsElement>("details.fuquiz-guide");
        if (guide) guide.open = true;
        reveal(guide);
      },
    },
    {
      id: "games-defense",
      title: t("Defense"),
      english: "Defense",
      where: games,
      aliases: [
        "suji",
        "genbutsu",
        "safe tiles",
        "one chance",
        "no chance",
        "kabe",
        "wall",
        "betaori",
        "fold",
        "defense quiz",
        "dealing in",
        "urasuji",
        "matagi suji",
        "aida yonken",
        "suji trap",
        "hikkake",
        "seven pairs defense",
        "chiitoitsu defense",
        "honitsu",
        "toitoi",
        "dora danger",
      ],
      open: () => {
        goGames("defense");
        top();
      },
    },
    {
      id: "games-efficiency",
      title: t("Practice hands"),
      english: "Practice hands",
      where: `${games} › ${t("Tile efficiency")}`,
      aliases: ["tile efficiency", "efficiency trainer", "shanten", "ukeire", "practice discards"],
      open: () => {
        goGames("efficiency");
        top();
      },
    },
    {
      id: "games-discard",
      title: t("My hand: best discard"),
      english: "My hand: best discard",
      where: `${games} › ${t("Live game")}`,
      aliases: ["what to discard", "discard advice", "best discard", "advisor", "my hand", "hand value", "push", "fold", "push or fold", "defense", "betaori", "should I fold", "oshi hiki", "waits", "tenpai"],
      open: () => {
        goGames("live");
        const advisor = document.querySelector<HTMLDetailsElement>(".live-advisor");
        if (advisor) {
          advisor.open = true;
          advisor.scrollIntoView();
        } else top();
      },
    },
  ];
}

/** Every searchable thing, built when the search opens (so it has the current language and club data). */
export function searchEntries(club: ClubSearchHooks): SearchEntry[] {
  const entries: SearchEntry[] = pages().map(({ id, title, english, where, aliases, open }) => ({
    id: `page:${id}`,
    title,
    where,
    kind: "page",
    keys: [title, english, ...aliases],
    open,
  }));

  const yakuWhere = `${t("My games")} › ${t("Score calculator")} › ${t("Yaku list")}`;
  for (const yaku of referenceYaku(yakuList)) {
    const translated = YAKU_NAMES[yaku.id];
    const description = YAKU_DESCRIPTIONS[yaku.id];
    // The name shown in the Yaku list: the usual name in the chosen language, or the romaji.
    const lang = language();
    const title = (lang !== "en" && translated?.[lang]) || yaku.name;
    entries.push({
      id: `yaku:${yaku.id}`,
      title,
      where: yakuWhere,
      kind: "yaku",
      keys: [yaku.name, ...(translated ? [translated.ja, translated.ko, translated.zh] : []), yaku.description, ...(description ? [description.ja, description.ko, description.zh] : [])],
      open: () => {
        goTool("yaku");
        // Clear the Yaku list's own filter, which could be hiding the row.
        const filter = document.querySelector<HTMLInputElement>(".ysheet-search");
        if (filter && filter.value !== "") {
          filter.value = "";
          filter.dispatchEvent(new Event("input"));
        }
        const row = document.querySelector<HTMLElement>(`[data-yaku="${yaku.id}"]`);
        const details = row?.querySelector("details");
        if (details) details.open = true;
        reveal(row);
      },
    });
  }

  for (const section of CLUB_RULE_SECTIONS) {
    entries.push({
      id: `rule:${section.title}`,
      title: section.title,
      where: `${t("Club stats")} › ${t("Club rules")}`,
      kind: "rule",
      keys: [section.title, ...section.rules],
      open: () => {
        goClub("rules");
        reveal([...document.querySelectorAll(".club-content .card")].find((card) => card.querySelector("h2")?.textContent === section.title));
      },
    });
  }

  for (const guideSection of STAT_GUIDE) {
    for (const term of guideSection.entries) {
      entries.push({
        id: `term:${term.term}`,
        title: term.term,
        where: `${t("Club stats")} › ${t("What the stats mean")}`,
        kind: "term",
        keys: [term.term, term.text],
        open: () => {
          goClub("overview");
          const guide = document.querySelector<HTMLDetailsElement>("details.stat-guide");
          if (guide) guide.open = true;
          reveal([...(guide?.querySelectorAll("dt") ?? [])].find((title) => title.textContent === term.term));
        },
      });
    }
  }

  for (const player of club.players()) {
    entries.push({
      id: `player:${player.id}`,
      title: player.name,
      where: t("Club stats"),
      kind: "player",
      keys: searchKeys(player.name).concat(player.name),
      open: () => {
        goSection("club");
        club.openPlayer(player.id);
      },
    });
  }
  return entries;
}
