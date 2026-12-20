/**
 * Downloads game results from the UIUC Riichi club site into club-data/<semester>.json.
 *
 * Usage: npm run import-club -- [semester ...]   (default: fa26)
 *
 * Pages are fetched one at a time with a pause between them to go easy on the club's server.
 * After importing, each player's games, average placement, and points are checked against the
 * club's own ranking page so mistakes in reading the pages show up right away.
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { placements, rankedPoints, type ClubGame, type ClubSemester } from "../src/club/clubData";
import { fillRatesAfter, historyPageCount, mergeGames, parsePlayerGames, parsePlayerList, semesterOrder } from "../src/club/parseClubPages";

const SITE = "https://uiucriichi.web.illinois.edu";
const OUTPUT_DIRECTORY = "club-data";
const PAUSE_MS = 500;
const ATTEMPTS = 4;

const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/** Fetches a page, retrying with longer waits if the connection drops (e.g. on a phone hotspot). */
async function fetchPage(path: string): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(`${SITE}${path}`);
      if (!response.ok) {
        throw new Error(`${path}: HTTP ${response.status}`);
      }
      const text = await response.text();
      await pause(PAUSE_MS);
      return text;
    } catch (error) {
      if (attempt === ATTEMPTS) throw error;
      const wait = PAUSE_MS * 4 ** attempt;
      console.log(`\n  ${path} failed (${error instanceof Error ? error.message : error}); retrying in ${wait / 1000}s...`);
      await pause(wait);
    }
  }
}

/** Compares what we computed from the games with the club's ranking page. */
function checkAgainstSite(data: ClubSemester): string[] {
  const problems: string[] = [];
  for (const player of data.players) {
    const games = data.games.filter((game) => game.seats.some((seat) => seat.playerId === player.id));
    const places: number[] = [];
    let points = 0;
    let siteRowPoints = 0;
    for (const game of games) {
      const scores = game.seats.map((seat) => seat.score);
      const index = game.seats.findIndex((seat) => seat.playerId === player.id);
      places.push(placements(scores)[index]);
      points += rankedPoints(scores)[index];
      siteRowPoints += game.seats[index].pointChange ?? 0;
    }
    const average = places.reduce((sum, place) => sum + place, 0) / Math.max(1, places.length);
    if (games.length !== player.gamesPlayed) {
      problems.push(`${player.name}: ${games.length} games found, site says ${player.gamesPlayed}`);
    }
    if (Math.abs(average - player.averagePlacement) > 0.006) {
      problems.push(`${player.name}: average placement ${average.toFixed(2)}, site says ${player.averagePlacement}`);
    }
    if (Math.abs(points - player.points) > 0.15) {
      // If the site's own game rows add up to our total, the ranking page has an adjustment that
      // isn't in the game list (e.g. a penalty or correction added by the club), not a reading error.
      const reason =
        Math.abs(siteRowPoints - points) <= 0.15
          ? ` (the site's own game list adds up to ${points.toFixed(1)} too, so the ranking page includes an adjustment outside the games)`
          : "";
      problems.push(`${player.name}: ${points.toFixed(1)} points, ranking page says ${player.points}${reason}`);
    }
  }
  return problems;
}

/** Every game on a player's page, following the match history's pages (10 games each). */
async function readPlayerGames(semester: string, playerId: string): Promise<ClubGame[]> {
  const path = `/semester/${semester}/player/${playerId}`;
  const firstPage = await fetchPage(path);
  const games = parsePlayerGames(firstPage, playerId);
  for (let page = 2; page <= historyPageCount(firstPage); page++) {
    games.push(...parsePlayerGames(await fetchPage(`${path}?page=${page}`), playerId, games.length));
  }
  return games;
}

async function importSemester(semester: string): Promise<void> {
  console.log(`\n${semester}: reading the ranking page...`);
  const players = parsePlayerList(await fetchPage(`/semester/${semester}/players`));
  if (players.length === 0) {
    console.log(`${semester}: the club site has no games for this semester, so nothing was saved.`);
    return;
  }
  console.log(`${semester}: ${players.length} players. Reading each player's games...`);

  const gameLists = [];
  for (const [index, player] of players.entries()) {
    gameLists.push(await readPlayerGames(semester, player.id));
    process.stdout.write(`\r  ${index + 1}/${players.length}`);
  }
  console.log();

  const data: ClubSemester = {
    semester,
    importedAt: new Date().toISOString(),
    players,
    games: mergeGames(gameLists),
  };
  // Each game's Rate after it, worked back from today's Rate through the later semesters' games.
  const laterGames: ClubGame[] = [];
  for (const file of await readdir(OUTPUT_DIRECTORY).catch(() => [])) {
    const other = file.replace(/\.json$/, "");
    if (!/^(fa|sp|su)\d\d$/.test(other) || semesterOrder(other) <= semesterOrder(semester)) continue;
    laterGames.push(...(JSON.parse(await readFile(`${OUTPUT_DIRECTORY}/${file}`, "utf8")) as ClubSemester).games);
  }
  fillRatesAfter(data, laterGames);
  const problems = checkAgainstSite(data);
  await mkdir(OUTPUT_DIRECTORY, { recursive: true });
  await writeFile(`${OUTPUT_DIRECTORY}/${semester}.json`, JSON.stringify(data));
  console.log(`${semester}: saved ${data.games.length} games to ${OUTPUT_DIRECTORY}/${semester}.json`);
  if (problems.length === 0) {
    console.log(`${semester}: every player's games, average placement, and points match the club site.`);
  } else {
    console.log(`${semester}: ${problems.length} mismatch(es) with the club site:`);
    for (const problem of problems) console.log(`  - ${problem}`);
  }
}

const semesters = process.argv.slice(2);
const chosen = semesters.length > 0 ? semesters : ["fa26"];
for (const semester of chosen) {
  if (!/^(fa|sp|su)\d\d$/.test(semester)) {
    console.error(`"${semester}" doesn't look like a semester (e.g. fa26, sp26, su26).`);
    process.exit(1);
  }
}
// Newest first: an older semester's Rates are worked back through the newer semesters' games.
for (const semester of [...chosen].sort((first, second) => semesterOrder(second) - semesterOrder(first))) {
  await importSemester(semester);
}
