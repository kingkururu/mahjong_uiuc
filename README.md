# UIUC Riichi Companion

A web app for members of the UIUC Riichi club and anyone learning riichi mahjong. It shows the
club's ranked-game stats (player pages, leaderboards, comparisons, records, club rules), keeps
score at the table during a live game, logs your own games, and has practice tools for scoring,
tile efficiency, and defense. It works on a phone and in English, Japanese, Korean, and Chinese.

<!-- Screenshot goes here -->

## Try it

Open **https://kingkururu.github.io/uiuc-riichi-companion/** on a phone or computer. Nothing to
install. Your logged games and settings are saved in that browser only.

## Run it from the code

Needs [Node.js](https://nodejs.org/) 18 or newer.

```bash
npm install
npm run import-club
npm run dev
```

Then open the address it prints (usually http://localhost:5173). `npm run import-club` downloads the
current semester's club games into `club-data/` (add semesters to get more, e.g.
`npm run import-club -- fa26 sp26`).

Run the tests with `npm test`.

## Built with

TypeScript and Vite, tested with Vitest, and published on GitHub Pages. A scheduled GitHub Actions
job refreshes the club data from the club's site.

## How it was made

I built this app by directing Claude Code: I described what I wanted and checked the results, and
Claude wrote the code. The [`ai-logs/`](ai-logs/) folder holds the session logs, a record of how
it was built. `PLAN.md` records each change and why it was made.
