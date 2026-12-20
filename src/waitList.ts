/** Showing a hand's winning tiles (waits) and what each pays; used by Winning tiles and From tiles. */
import { t } from "./i18n";
import { formatPoints, limitLabel, type ScoreResult } from "./scoring";
import type { TileHandResult } from "./tileHand";
import { tileName, type TileCode } from "./tiles";
import { create, renderTile } from "./ui";
import type { Wait } from "./waits";

/** "2,000" for ron, "700/1,300" for a non-dealer tsumo, "1,300 all" for a dealer tsumo. */
function paymentText(score: ScoreResult): string {
  if (score.payments.length === 1) {
    const [payment] = score.payments;
    return payment.count > 1 ? t("{points} all", { points: formatPoints(payment.amount) }) : formatPoints(payment.amount);
  }
  const [fromDealer, fromNonDealer] = score.payments.map((payment) => formatPoints(payment.amount));
  return `${fromNonDealer}/${fromDealer}`;
}

/** One line for a ron or tsumo on this wait: payment, hand value, and the yaku. */
function valueLine(label: string, result: TileHandResult): HTMLElement {
  const line = create("div", "wait-value");
  line.append(create("span", "wait-value-label", label));
  if (!result.ok) {
    const noYaku = result.noYaku === true;
    line.append(create("span", "wait-value-none", noYaku ? t("No yaku: can't win this way") : result.errors[0]));
    return line;
  }
  const { best } = result;
  const handValue =
    best.han.yakumanCount > 0
      ? limitLabel(best.score.limitName) ?? t("Yakuman")
      : [t("{han} han {fu} fu", { han: best.han.han, fu: best.fu }), limitLabel(best.score.limitName)].filter(Boolean).join(" · ");
  // "Riichi: 1 han" → "Riichi"; dora lines keep their count ("Dora 2").
  const yaku = best.han.lines.map((text) => text.replace(/: (\d+) han$/, (_, han: string) => (/dora|red five/i.test(text) ? ` ${han}` : "")));
  line.append(
    create("strong", "wait-value-points", paymentText(best.score)),
    create("span", "wait-value-hand", handValue),
    create("span", "wait-value-yaku", yaku.join(", ")),
  );
  return line;
}

/** One winning tile: the tile, copies left, and its ron and tsumo value; with `onPick`, a button to use it. */
function waitRow(wait: Wait, onPick?: (tile: TileCode) => void): HTMLElement {
  const row = create("li", "wait-row");
  const tile = create("div", "wait-tile");
  tile.append(renderTile(wait.tile), create("span", "wait-left", t("{count} left", { count: wait.unseen })));
  const values = create("div", "wait-values");
  values.append(create("span", "wait-name", tileName(wait.tile)), valueLine(t("Ron"), wait.ron), valueLine(t("Tsumo"), wait.tsumo));
  if (onPick) {
    const pick = create("button", "wait-pick", t("Use as winning tile"));
    pick.type = "button";
    pick.setAttribute("aria-label", t("Use {tile} as the winning tile", { tile: tileName(wait.tile) }));
    pick.addEventListener("click", () => onPick(wait.tile));
    values.append(pick);
  }
  row.append(tile, values);
  if (!wait.ron.ok && !wait.tsumo.ok) row.classList.add("wait-row-dead");
  return row;
}

/**
 * A summary ("Tenpai on 2 tiles · 8 unseen copies"), a note on what the numbers mean, and one row per
 * winning tile; or a "not tenpai" message when no tile completes the hand.
 */
export function waitResults(waits: Wait[], options: { isDealer: boolean; isOpen: boolean; onPick?: (tile: TileCode) => void }): HTMLElement[] {
  if (waits.length === 0) return [create("p", "status status-warning", "Not tenpai: no single tile completes this hand yet.")];
  const totalLeft = waits.reduce((sum, wait) => sum + wait.unseen, 0);
  const summary = create(
    "p",
    "wait-summary",
    t("Tenpai on {count} tile(s) · {left} unseen", { count: waits.length, left: totalLeft }),
  );
  const note = create(
    "p",
    "hint",
    [
      options.isDealer ? t("Dealer payments, before honba.") : t("Non-dealer payments, before honba."),
      options.isOpen ? t("Open hand: no riichi, and some yaku are worth less.") : "",
      t("“Left” counts copies not in your hand, your calls, or the dora indicators."),
    ]
      .filter(Boolean)
      .join(" "),
  );
  const list = create("ol", "wait-list");
  list.append(...waits.map((wait) => waitRow(wait, options.onPick)));
  return [summary, note, list];
}
