/** The "Chart" tab: what each han/fu combination pays, built from the scoring engine. */
import { t } from "./i18n";
import type { Rules } from "./rules";
import { calculateScore, formatPoints, type ScoreResult } from "./scoring";
import { buildSegmented, create } from "./ui";

const CHART_FU = [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110];
const CHART_HAN = [1, 2, 3, 4];
const LIMITS: [label: string, han: number][] = [
  [t("Mangan (5 han)"), 5],
  [t("Haneman (6–7 han)"), 6],
  [t("Baiman (8–10 han)"), 8],
  [t("Sanbaiman (11–12 han)"), 11],
  [t("Yakuman (13+ han)"), 13],
];

type Seat = "non-dealer" | "dealer";

/**
 * Combinations that can't happen: 20 fu only comes from pinfu tsumo (at least 2 han with menzen tsumo),
 * and 25 fu only from chiitoitsu (at least 2 han, and 3 on tsumo).
 */
function isPossible(han: number, fu: number, winType: "ron" | "tsumo"): boolean {
  if (fu === 20) return winType === "tsumo" && han >= 2;
  if (fu === 25) return winType === "ron" ? han >= 2 : han >= 3;
  return true;
}

function score(han: number, fu: number, isDealer: boolean, winType: "ron" | "tsumo", rules: Rules): ScoreResult {
  return calculateScore(
    { han, fu, yakumanCount: 0 },
    { isDealer, winType, honba: 0, riichiSticks: 0 },
    rules,
  );
}

/** "1,000/2,000" for a non-dealer tsumo or "2,000 all" for a dealer tsumo. */
function tsumoText(result: ScoreResult): string {
  if (result.payments.length === 1) return t("{points} all", { points: formatPoints(result.payments[0].amount) });
  const [fromDealer, fromNonDealer] = result.payments.map((payment) => formatPoints(payment.amount));
  return `${fromNonDealer}/${fromDealer}`;
}

function scoreCell(han: number, fu: number, isDealer: boolean, rules: Rules): HTMLTableCellElement {
  const cell = create("td");
  const ronPossible = isPossible(han, fu, "ron");
  const tsumoPossible = isPossible(han, fu, "tsumo");
  if (!ronPossible && !tsumoPossible) {
    cell.className = "chart-impossible";
    cell.textContent = "—";
    cell.setAttribute("aria-label", t("Not possible"));
    return cell;
  }
  const ron = score(han, fu, isDealer, "ron", rules);
  if (ron.limitName) cell.classList.add("chart-limit");
  cell.append(
    create("span", "chart-ron", ronPossible ? formatPoints(ron.payments[0].amount) : "—"),
    create("span", "chart-tsumo", tsumoPossible ? tsumoText(score(han, fu, isDealer, "tsumo", rules)) : "—"),
  );
  return cell;
}

export function initScoreChart(container: HTMLElement, rules: Rules): void {
  let seat: Seat = "non-dealer";

  const card = create("section", "card");
  card.append(
    create("h2", "", t("Score chart")),
    create(
      "p",
      "hint",
      t("Top number: ron (paid by the discarder). Bottom: tsumo, written as non-dealer / dealer payment, or “all” when the dealer wins. Shaded cells are mangan."),
    ),
  );
  const tableArea = create("div", "score-chart-area");
  const limitsArea = create("div");

  function render(): void {
    const isDealer = seat === "dealer";
    const table = create("table", "chart");
    const head = create("tr");
    head.append(create("th", "", t("Fu")), ...CHART_HAN.map((han) => create("th", "", t("{count} han", { count: han }))));
    table.append(create("thead"));
    table.tHead!.append(head);
    const body = create("tbody");
    for (const fu of CHART_FU) {
      const row = create("tr");
      row.append(create("th", "", `${fu}`), ...CHART_HAN.map((han) => scoreCell(han, fu, isDealer, rules)));
      body.append(row);
    }
    table.append(body);
    tableArea.replaceChildren(table);

    const limits = create("table", "chart chart-limits");
    const limitHead = create("tr");
    limitHead.append(create("th", "", t("Limit hand")), create("th", "", t("Ron")), create("th", "", t("Tsumo")));
    limits.append(create("thead"));
    limits.tHead!.append(limitHead);
    const limitBody = create("tbody");
    for (const [label, han] of LIMITS) {
      const row = create("tr");
      row.append(
        create("th", "", label),
        create("td", "", formatPoints(score(han, 30, isDealer, "ron", rules).payments[0].amount)),
        create("td", "", tsumoText(score(han, 30, isDealer, "tsumo", rules))),
      );
      limitBody.append(row);
    }
    limits.append(limitBody);
    limitsArea.replaceChildren(create("h3", "", t("Limit hands (fu don't matter)")), limits);
  }

  const refreshSeat = buildSegmented<Seat>(
    card,
    t("Winner"),
    [
      { value: "non-dealer", label: t("Non-dealer") },
      { value: "dealer", label: t("Dealer") },
    ],
    () => seat,
    (value) => (seat = value),
    () => {
      refreshSeat();
      render();
    },
  );

  const notes = create("div");
  notes.append(
    create("h3", "", t("Rules used")),
    create(
      "p",
      "hint",
      `${rules.kiriageMangan ? t("Kiriage mangan: 4 han 30 fu and 3 han 60 fu count as mangan.") : t("No kiriage mangan.")} ` +
        t("Each honba adds {points} ({each} from each player on tsumo).", { points: formatPoints(rules.honbaPoints), each: formatPoints(rules.honbaPoints / 3) }),
    ),
  );

  card.append(tableArea, limitsArea, notes);
  container.append(card);
  refreshSeat();
  render();
}
