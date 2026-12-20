/**
 * Entering a finished game in the club Discord. Results go in #ranked-game-results with the club bot's
 * slash command `/result player1 score1 player2 score2 player3 score3 player4 score4`, where each player
 * box is a Discord member picked from a list. That can't be filled by pasting one message, so the app
 * lists the values box by box, with a copy button for each score.
 */
import { t } from "./i18n";
import { create } from "./ui";

export const CLUB_DISCORD_INVITE = "https://discord.gg/D47P6jdmr";

export interface ResultField {
  /** The command's box names, e.g. "player1" and "score1". */
  playerField: string;
  scoreField: string;
  name: string;
  /** Final score, leftover riichi sticks included (the bot takes raw scores like 28400). */
  score: number;
}

/** The `/result` boxes in order: players by finishing place (ties keep seat order) with their final scores. */
export function resultFields(players: string[], scores: number[]): ResultField[] {
  const order = players.map((_, seat) => seat).sort((first, second) => scores[second] - scores[first] || first - second);
  return order.map((seat, index) => ({
    playerField: `player${index + 1}`,
    scoreField: `score${index + 1}`,
    name: players[seat],
    score: scores[seat],
  }));
}

/** Copies text, falling back to the old copy command where the clipboard API isn't allowed (plain http). */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = create("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.append(field);
    field.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      field.remove();
    }
  }
}

/** The `/result` boxes to fill in, with copy buttons for the scores and a link to the club Discord. */
export function discordSharePanel(players: string[], scores: number[]): HTMLElement {
  const panel = create("div", "discord-share");
  const status = create("p", "status");
  status.setAttribute("aria-live", "polite");

  const steps = create("ol", "discord-steps");
  steps.append(
    create("li", "", t("Open Discord and go to #ranked-game-results.")),
    create("li", "", t("Type /result and pick the club bot's command.")),
    create("li", "", t("Fill the boxes in this order: pick each player from Discord's member list, and paste or type each score.")),
  );

  const list = create("ol", "discord-fields");
  for (const field of resultFields(players, scores)) {
    const item = create("li", "discord-field");
    const player = create("div", "discord-field-player");
    player.append(create("code", "", field.playerField), create("strong", "", field.name));
    const score = create("div", "discord-field-score");
    const copy = create("button", "discord-copy", t("Copy"));
    copy.type = "button";
    copy.setAttribute("aria-label", t("Copy {name}'s score, {score}", { name: field.name, score: field.score }));
    copy.addEventListener("click", async () => {
      const copied = await copyText(String(field.score));
      status.textContent = copied
        ? t("Copied {score} for {field} ({name}).", { score: field.score, field: field.scoreField, name: field.name })
        : t("Couldn't copy: type {score} for {field}.", { score: field.score, field: field.scoreField });
      status.classList.toggle("status-error", !copied);
    });
    score.append(create("code", "", field.scoreField), create("strong", "discord-score", String(field.score)), copy);
    item.append(player, score);
    list.append(item);
  }

  const open = create("a", "discord-share-open", t("Open Discord"));
  open.href = CLUB_DISCORD_INVITE;
  open.target = "_blank";
  open.rel = "noopener";

  panel.append(create("h3", "", t("Enter the result in Discord")), steps, list, status, open);
  return panel;
}
