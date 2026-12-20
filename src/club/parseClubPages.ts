/**
 * Reads the club site's HTML pages into plain data. Uses text matching rather than a browser DOM
 * so the import script can run in Node.
 */
import type { ClubGame, ClubPlayer, Seat } from "./clubData";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };

/** Removes tags, decodes common HTML entities, and collapses whitespace. */
export function htmlToText(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (match, entity: string) => {
      if (entity.startsWith("#x")) return String.fromCodePoint(parseInt(entity.slice(2), 16));
      if (entity.startsWith("#") && !(entity in ENTITIES)) return String.fromCodePoint(Number(entity.slice(1)));
      return ENTITIES[entity] ?? match;
    })
    .replace(/\s+/g, " ")
    .trim();
}

/** Parses a number as the site shows it, e.g. "1,024.5", "-10,200", "+21.7", or "39.5%". */
function parseNumber(text: string): number {
  const cleaned = text.replace(/[,%+\s]/g, "");
  const value = Number(cleaned);
  if (cleaned === "" || Number.isNaN(value)) {
    throw new Error(`Not a number: "${text}"`);
  }
  return value;
}

/** The text of the first element with this class inside `html`. */
function textOfClass(html: string, className: string): string | null {
  const match = html.match(new RegExp(`<(\\w+)[^>]*class="[^"]*\\b${className}\\b[^"]*"[^>]*>([\\s\\S]*?)</\\1>`));
  return match ? htmlToText(match[2]) : null;
}

/** The value next to a label in a player card's stat list (<dt>label</dt><dd>value</dd>). */
function statValue(card: string, label: string): number {
  for (const [, term, value] of card.matchAll(/<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)) {
    if (htmlToText(term) === label) return parseNumber(htmlToText(value));
  }
  throw new Error(`Couldn't find "${label}" in a player card`);
}

/** The all-time Rate on a player card ("<small>Rate 1557</small>"), or null if the card has none. */
function rateOf(card: string): number | null {
  const text = card.match(/<small[^>]*>\s*Rate\s*([^<]*)<\/small>/)?.[1];
  return text ? parseNumber(htmlToText(text)) : null;
}

/** Players from a semester's ranking page (/semester/<id>/players), one card per player. */
export function parsePlayerList(html: string): ClubPlayer[] {
  const players: ClubPlayer[] = [];
  const cardPattern = /<a\b[^>]*\bhref="\/semester\/[^/"]+\/player\/(\d+)"[^>]*>([\s\S]*?)<\/a>/g;
  for (const [, id, card] of html.matchAll(cardPattern)) {
    // Only ranking cards; links elsewhere on the page (e.g. the menu) don't have a stat list.
    if (!card.includes("player-card-stats")) continue;
    // The heading is "<span class="campus-position">#1</span>Name"; drop the position.
    const heading = card.match(/<h3[^>]*>([\s\S]*?)<\/h3>/)?.[1] ?? "";
    const name = htmlToText(heading.replace(/<span[^>]*campus-position[^>]*>[\s\S]*?<\/span>/, ""));
    const percents = [...card.matchAll(/class="placement-share"[\s\S]*?<strong>([\s\S]*?)<\/strong>/g)].map(([, value]) =>
      parseNumber(htmlToText(value)),
    );
    if (!name || percents.length !== 4) {
      throw new Error(`Couldn't read the player card for ${id}: ${htmlToText(card)}`);
    }
    players.push({
      id,
      name,
      points: statValue(card, "Total PT"),
      gamesPlayed: statValue(card, "Games played"),
      averagePlacement: statValue(card, "Avg. placement"),
      placementPercents: percents as ClubPlayer["placementPercents"],
      rank: textOfClass(card, "card-rank") ?? "",
      rate: rateOf(card),
    });
  }
  return players;
}

/**
 * Games from a player's page (/semester/<id>/player/<playerId>): the match history table, where each
 * game lists the four players in finishing order and the page owner's row is marked "is-you".
 * The history is split into pages; `firstRow` is how many newer games came on earlier pages.
 */
export function parsePlayerGames(html: string, playerId: string, firstRow = 0): ClubGame[] {
  const table = html.match(/<table[^>]*\bmatch-table\b[^>]*>([\s\S]*?)<\/table>/)?.[1] ?? "";
  const body = table.match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/)?.[1] ?? "";
  const games: ClubGame[] = [];
  for (const [rowIndex, [, row]] of [...body.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].entries()) {
    const date = htmlToText(row.match(/<td>([\s\S]*?)<\/td>/)?.[1] ?? "");
    // Two number cells: "Your PT", then "Your Rate" (the change in the club's Rate).
    const [pointCell, rateCell] = [...row.matchAll(/<td[^>]*class="pt-value"[^>]*>([\s\S]*?)<\/td>/g)].map(([, cell]) => htmlToText(cell));
    const pointChange = parseNumber(pointCell ?? "");
    const rateChange = rateCell ? parseNumber(rateCell) : null;
    const players = row.split(/<div class="match-player\b/).slice(1);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || players.length !== 4) {
      throw new Error(`Couldn't read a game row on player ${playerId}'s page: ${htmlToText(row)}`);
    }
    const seats = players.map((player): Seat => {
      const isThisPlayer = /^[^"]*\bis-you\b/.test(player);
      return {
        name: htmlToText(player.match(/<a[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? ""),
        score: parseNumber(htmlToText(player.match(/<small[^>]*>([\s\S]*?)<\/small>/)?.[1] ?? "")),
        playerId: isThisPlayer ? playerId : null,
        pointChange: isThisPlayer ? pointChange : null,
        pageRow: isThisPlayer ? firstRow + rowIndex : null,
        rateChange: isThisPlayer ? rateChange : null,
        rateAfter: null,
      };
    }) as ClubGame["seats"];
    games.push({ date, seats });
  }
  return games;
}

/** How many pages a player's match history has (1 if the page doesn't say). */
export function historyPageCount(html: string): number {
  const pages = html.match(/<nav[^>]*\bhistory-pagination\b[^>]*\bdata-pages="(\d+)"/)?.[1];
  return pages ? Number(pages) : 1;
}

/** Identifies the same game seen from different players' pages. */
export function gameKey(game: ClubGame): string {
  return `${game.date}|${game.seats.map((seat) => `${seat.name}:${seat.score}`).join("|")}`;
}

/** Combines the same games seen on several players' pages, filling in every known seat. */
export function mergeGames(gameLists: ClubGame[][]): ClubGame[] {
  const merged = new Map<string, ClubGame>();
  for (const games of gameLists) {
    for (const game of games) {
      const key = gameKey(game);
      const existing = merged.get(key);
      if (!existing) {
        merged.set(key, structuredClone(game));
        continue;
      }
      game.seats.forEach((seat, index) => {
        if (seat.playerId) {
          existing.seats[index].playerId = seat.playerId;
          existing.seats[index].pointChange = seat.pointChange;
          existing.seats[index].pageRow = seat.pageRow;
          existing.seats[index].rateChange = seat.rateChange;
          existing.seats[index].rateAfter = seat.rateAfter;
        }
      });
    }
  }
  return [...merged.values()].sort((first, second) => second.date.localeCompare(first.date));
}

/** Orders semester ids in time: "sp26" < "su26" < "fa26" < "sp27". */
export function semesterOrder(semester: string): number {
  const term = { sp: 0, su: 1, fa: 2 }[semester.slice(0, 2)] ?? 0;
  return Number(semester.slice(2)) * 3 + term;
}

/**
 * Fills in each seat's Rate after the game. The site shows only today's Rate and each game's change,
 * so this works backward: today's Rate, minus every change in later semesters (`laterGames`), then
 * minus each game's change going from newest to oldest. A seat whose chain is missing a change stays null.
 */
export function fillRatesAfter(data: { players: ClubPlayer[]; games: ClubGame[] }, laterGames: ClubGame[]): void {
  for (const player of data.players) {
    const mine = (games: ClubGame[]) => games.flatMap((game) => game.seats.filter((seat) => seat.playerId === player.id));
    const later = mine(laterGames);
    let running: number | null = player.rate ?? null;
    for (const seat of later) {
      if (running === null || seat.rateChange == null) running = null;
      else running -= seat.rateChange;
    }
    const seats = mine(data.games).sort((first, second) => (first.pageRow ?? 0) - (second.pageRow ?? 0));
    for (const seat of seats) {
      seat.rateAfter = running === null ? null : Math.round(running * 100) / 100;
      if (running !== null && seat.rateChange != null) running -= seat.rateChange;
      else running = null;
    }
  }
}
