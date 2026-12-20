/** Plain-language explanations of every stat and term in the Club section. */
import { t } from "../i18n";
import { create } from "../ui";
import { BIG_WIN_SCORE, CLOSE_FINISH, RECENT_GAMES } from "./clubStats";

export interface GuideEntry {
  term: string;
  text: string;
}

export interface GuideSection {
  title: string;
  entries: GuideEntry[];
}

const thousands = (value: number) => value.toLocaleString("en-US");

export const STAT_GUIDE: GuideSection[] = [
  {
    title: t("Points and placement"),
    entries: [
      {
        term: t("Club points"),
        text: t("The club's ranking score for one game: (final score − 25,000) ÷ 1,000, plus placement points of +45 for 1st, +5 for 2nd, −15 for 3rd, and −35 for 4th. Example: 1st with 42,700 gives 17.7 + 45 = +62.7. Totals add this up over every game; \"per game\" is the average. Tied players split their placement points."),
      },
      {
        term: t("Average placement"),
        text: t("The average finishing place, from 1 (always 1st) to 4 (always last). Lower is better. A player who finishes every place equally often averages 2.50."),
      },
      {
        term: t("1st / 2nd / 3rd / 4th place (%)"),
        text: t("The share of games finished in each place. An average player gets about 25% of each. Avoiding 4th matters most: it costs at least 35 points."),
      },
      {
        term: t("1st or 2nd"),
        text: t("The share of games finished in the top two, the places that earn positive placement points."),
      },
      {
        term: t("Average final score"),
        text: t("Points on the table at the end of a game, averaged. Everyone starts with 25,000, so above 25,000 means winning points from the table on average."),
      },
      {
        term: t("Ended below 0"),
        text: t("The share of games that ended with negative points. The club plays on below 0 (no busting), so this shows how often a game went badly wrong."),
      },
      {
        term: t("Finished {score}+", { score: thousands(BIG_WIN_SCORE) }),
        text: t("The share of games ended with {score} or more: big wins, usually from a large hand or several wins.", { score: thousands(BIG_WIN_SCORE) }),
      },
    ],
  },
  {
    title: t("Consistency (standard deviation)"),
    entries: [
      {
        term: t("Standard deviation (std. dev., SD)"),
        text: t("How much results vary from game to game: how far a typical game lands from the player's own average. Small means steady, predictable games; large means boom or bust. Example: a placement standard deviation of 0.5 means games usually finish within about half a place of the player's average; someone who finishes 1st, 2nd, 3rd, and 4th equally often has about 1.12."),
      },
      {
        term: t("Placement / final score / club points std. dev."),
        text: t("The same idea measured in places, in final-score points, or in club points per game. Steady isn't automatically good: someone can be steady and average. Read it together with the averages."),
      },
    ],
  },
  {
    title: t("Comparing with others"),
    entries: [
      {
        term: t("Regulars"),
        text: t("Players with at least 10 games (or the minimum you choose). Comparisons use only regulars so a player with one lucky game doesn't skew them."),
      },
      {
        term: t("Club median"),
        text: t("The middle value when all regulars are lined up: half are above it, half below. It's used instead of the average so a few extreme players don't pull it."),
      },
      {
        term: t("Better than X% of regulars"),
        text: t("The share of regulars with a worse value on that stat (ties count as half). 50% is right in the middle; higher is better. For standard deviation, \"steadier than\" works the same way."),
      },
      {
        term: t("Placed higher–lower"),
        text: t("For two players' games together: how many times the first finished above the second, and how many times below. Example: 9–4 means 9 games ahead and 4 behind."),
      },
      {
        term: t("Points together / per game"),
        text: t("In \"Who they play with\": a player's club points added up over only the games they shared a table with that opponent, and that total divided by the number of games. Positive means they gained points with that opponent at the table."),
      },
      {
        term: t("Better on N stats (Compare)"),
        text: t("In the side-by-side table, how many rows each player has the best value in (marked ▲). Only stats where higher or lower is clearly better count; 2nd- and 3rd-place rates don't."),
      },
    ],
  },
  {
    title: t("Patterns"),
    entries: [
      {
        term: t("Last {count} games / form", { count: RECENT_GAMES }),
        text: t("Average placement over the {count} most recent games. The form chart shows this after every game, so you can see a player heating up or cooling down.", { count: RECENT_GAMES }),
      },
      {
        term: t("Nearly placed higher / lower"),
        text: t("Games that ended within {points} points of the place above (or below), where one small win or payment would have changed the placement.", { points: thousands(CLOSE_FINISH) }),
      },
      {
        term: t("Game of the day"),
        text: t("Results in a player's 1st, 2nd, 3rd... game on the same day, to see whether they warm up or tire out."),
      },
      {
        term: t("Table strength"),
        text: t("Games split into thirds by how strong the other three players were, using those players' own average placements. Shows whether a player does better against easier tables."),
      },
      {
        term: t("Rank (段 / 级)"),
        text: t("The rank the club site shows for each player, set by the club: 级 (kyu) ranks come before 段 (dan) ranks, and a higher dan number is a higher rank."),
      },
    ],
  },
];

/** A collapsible "What the stats mean" card. */
export function statGuideCard(): HTMLElement {
  const details = create("details", "card stat-guide");
  details.append(create("summary", "", t("What the stats mean")));
  for (const section of STAT_GUIDE) {
    details.append(create("h3", "", section.title));
    const list = create("dl", "stat-guide-list");
    for (const entry of section.entries) {
      list.append(create("dt", "", entry.term), create("dd", "", entry.text));
    }
    details.append(list);
  }
  return details;
}
