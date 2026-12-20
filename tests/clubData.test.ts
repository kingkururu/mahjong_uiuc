import { describe, expect, it } from "vitest";
import { placements, rankedPoints, type ClubGame } from "../src/club/clubData";
import { historyPageCount, mergeGames, parsePlayerGames, parsePlayerList } from "../src/club/parseClubPages";

describe("rankedPoints", () => {
  // Score lines and point changes as shown on the club site.
  it.each([
    [[42700, 39900, 12900, 4500], 0, 62.7],
    [[99600, 17600, 9700, -26900], 0, 119.6],
    [[55300, 25000, 23900, -4200], 2, -16.1],
    [[54600, 41700, 13900, -10200], 3, -70.2],
    [[35600, 31500, 29900, 3000], 1, 11.5],
  ])("%j gives seat %i %d points", (scores, seat, expected) => {
    expect(rankedPoints(scores)[seat]).toBe(expected);
  });

  it("splits placement points between tied players", () => {
    // Two players tied for 2nd share (5 + −15) / 2 = −5.
    expect(rankedPoints([40000, 25000, 25000, 10000])).toEqual([60, -5, -5, -50]);
    expect(placements([40000, 25000, 25000, 10000])).toEqual([1, 2, 2, 4]);
  });
});

// Copied from the club site's layout (October 2026), trimmed to what the parser reads.
const PLAYER_LIST_HTML = `
  <nav><a class="navbar-brand" href="/">UIUC Riichi</a></nav>
  <div class="player-cards"><a class="player-card" href="/semester/fa26/player/111">
    <div class="player-card-heading"><h3><span class="campus-position">#1</span>Alice &amp; Co</h3>
      <span class="card-rank-rate"><span class="card-rank">九段</span><small>Rate 1591</small></span></div>
    <div class="player-card-body">
    <div class="player-card-details"><dl class="player-card-stats"><div><dt>Total PT</dt><dd>1,024.5</dd></div>
      <div><dt>Games played</dt><dd>131</dd></div>
      <div><dt>Avg. placement</dt><dd>2.36</dd></div></dl>
    <div class="placement-breakdown"><div class="placement-share" title="44 games"><span><i class="slice-1"></i>1st</span><strong>33.6%</strong></div><div class="placement-share" title="22 games"><span><i class="slice-2"></i>2nd</span><strong>16.8%</strong></div><div class="placement-share" title="39 games"><span><i class="slice-3"></i>3rd</span><strong>29.8%</strong></div><div class="placement-share" title="26 games"><span><i class="slice-4"></i>4th</span><strong>19.8%</strong></div></div>
    </div></div>
  </a><a class="player-card" href="/semester/fa26/player/222">
    <div class="player-card-heading"><h3><span class="campus-position">#80</span>Bob</h3>
      <span class="card-rank-rate"><span class="card-rank">5级</span><small>Rate 1490</small></span></div>
    <div class="player-card-body">
    <div class="player-card-details"><dl class="player-card-stats"><div><dt>Total PT</dt><dd>-12.4</dd></div>
      <div><dt>Games played</dt><dd>3</dd></div>
      <div><dt>Avg. placement</dt><dd>3.00</dd></div></dl>
    <div class="placement-breakdown"><div class="placement-share"><strong>0.0%</strong></div><div class="placement-share"><strong>33.3%</strong></div><div class="placement-share"><strong>33.3%</strong></div><div class="placement-share"><strong>33.3%</strong></div></div>
    </div></div>
  </a></div>`;

/** A match history row: players in finishing order, with the page owner's entry marked "is-you". */
function gameRow(date: string, seats: [string, number][], you: number, change: string): string {
  const players = seats
    .map(
      ([name, score], index) => `
    <div class="match-player ${index === you ? "is-you" : ""}"><span class="placement-label">#${index + 1}</span>
      <span title="${name}"><a class="player-link" href="/semester/fa26/player/${index}">${name}</a><small class="d-block">${score.toLocaleString("en-US")}</small></span></div>`,
    )
    .join("");
  return `<tr><td>${date}</td><td><div class="match-players">${players}</div></td>
    <td class="pt-value">${change}</td><td class="pt-value">+0.84</td></tr>`;
}

/** A player page: the opponents table comes first, then the match history (and its page count). */
function playerPage(rows: string, pages = 1): string {
  return `<table class="table opponent-table"><tbody id="opponent-rows"><tr><th>Bob</th><td>+12</td></tr></tbody></table>
    <table class="table table-hover match-table" aria-label="Match history"><thead><tr><th>Date</th></tr></thead><tbody>${rows}</tbody></table>
    <nav class="module-pagination history-pagination" aria-label="Match history pages" data-page="1" data-pages="${pages}"></nav>`;
}

describe("parsePlayerList", () => {
  it("reads each player's id, name, stats, and rank", () => {
    const players = parsePlayerList(PLAYER_LIST_HTML);
    expect(players).toHaveLength(2);
    const [alice, bob] = players;
    expect(alice).toEqual({
      id: "111",
      name: "Alice & Co",
      points: 1024.5,
      gamesPlayed: 131,
      averagePlacement: 2.36,
      placementPercents: [33.6, 16.8, 29.8, 19.8],
      rank: "九段",
      rate: 1591,
    });
    expect(bob.points).toBe(-12.4);
    expect(bob.rank).toBe("5级");
  });
});

describe("parsePlayerGames and mergeGames", () => {
  const seats: [string, number][] = [
    ["Alice", 42700],
    ["Bob", 39900],
    ["Cara", 12900],
    ["Dan", -4500],
  ];
  const alicePage = playerPage(gameRow("2026-10-13", seats, 0, "+62.7"));
  const bobPage = playerPage(gameRow("2026-10-13", seats, 1, "+19.9"));

  it("marks the page owner's seat with their id and point change", () => {
    const [game] = parsePlayerGames(alicePage, "111");
    expect(game.date).toBe("2026-10-13");
    expect(game.seats[0]).toEqual({ name: "Alice", score: 42700, playerId: "111", pointChange: 62.7, pageRow: 0, rateChange: 0.84, rateAfter: null });
    expect(game.seats[1].playerId).toBeNull();
    expect(game.seats[3].score).toBe(-4500);
  });

  it("reads the match history, not the opponents table, and counts its pages", () => {
    const page = playerPage(gameRow("2026-10-13", seats, 0, "+62.7") + gameRow("2026-10-12", seats, 0, "+62.7"), 5);
    expect(parsePlayerGames(page, "111")).toHaveLength(2);
    expect(historyPageCount(page)).toBe(5);
    expect(historyPageCount("<p>no pages</p>")).toBe(1);
  });

  it("numbers rows continuously across history pages", () => {
    // The second page starts after the 10 newer games on page 1.
    const [game] = parsePlayerGames(alicePage, "111", 10);
    expect(game.seats[0].pageRow).toBe(10);
  });

  it("combines one game seen on two players' pages", () => {
    const merged: ClubGame[] = mergeGames([parsePlayerGames(alicePage, "111"), parsePlayerGames(bobPage, "222")]);
    expect(merged).toHaveLength(1);
    expect(merged[0].seats.map((seat) => seat.playerId)).toEqual(["111", "222", null, null]);
  });
});
