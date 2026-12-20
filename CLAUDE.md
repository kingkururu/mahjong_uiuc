# UIUC Riichi Companion

An app for the UIUC Riichi club: club stats imported from the club site (player pages,
leaderboards, ratings, Compare, records, club rules), a "My games" log with a live-game advisor,
and score tools (calculator, fu quiz, tile efficiency, defense practice).

## Project

- **Platform:** Web app (TypeScript + Vite, tests with Vitest), published to GitHub Pages at
  https://kingkururu.github.io/uiuc-riichi-companion/ with `npm run deploy` (from the public
  repository kingkururu/uiuc-riichi-companion).
- **Club data:** `npm run import-club -- <semesters>` downloads games into `club-data/` (not committed;
  the public site's refresh job keeps its own copy up to date). Ratings come from the club site's Rate;
  never write to or change the club's site.
- **History:** `PLAN.md` records what was built, when, and why. Keep it updated.

## Working together

- I say what done looks like before asking for a change. If not, state a finish line first.
- Write the code and keep explanations at the overview level (how the pieces fit), not line by line.
- Explain what was built or decided only when I ask directly; otherwise keep going.
- Ask me before a massive change that would tear apart many things.
- Before calling a feature done, check it yourself (tests, a phone-width look in the browser), then
  name one quick thing for me to try.
- Run `npx tsc --noEmit` and `npm test` before committing. Every phrase shown in the app needs
  Japanese, Korean, and Chinese translations (the i18n test checks this).
- Never commit secrets (`.env` files, keys, tokens) or build output.
