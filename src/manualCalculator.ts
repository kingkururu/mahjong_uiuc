/** The "Manual" tab: score a hand by checking its yaku and picking the fu. */
import { language, t } from "./i18n";
import type { Rules } from "./rules";
import { calculateScore, type WinType } from "./scoring";
import { buildCounter, create, element, scoreHeadline, showBreakdown, showMessage, showScore } from "./ui";
import {
  countHan,
  fixedFu,
  unavailableReason,
  yakuDisplayName,
  yakuList,
  type Dora,
  type HanCount,
  type HandConditions,
  type Yaku,
} from "./yaku";
import { YAKU_DESCRIPTIONS } from "./yakuText";

interface ManualState {
  isDealer: boolean;
  winType: WinType;
  isOpen: boolean;
  selectedYaku: Set<string>;
  dora: Dora;
  chosenFu: number;
  honba: number;
  riichiSticks: number;
}

const FU_OPTIONS = [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110];
const DEFAULT_FU = 30;

function initialState(): ManualState {
  return {
    isDealer: false,
    winType: "ron",
    isOpen: false,
    selectedYaku: new Set(),
    dora: { dora: 0, redFives: 0, uraDora: 0 },
    chosenFu: DEFAULT_FU,
    honba: 0,
    riichiSticks: 0,
  };
}

function groupName(yaku: Yaku): string {
  if (yaku.isYakuman) return t("Yakuman");
  if (yaku.closedValue === 1) return t("1 han");
  if (yaku.closedValue === 2) return t("2 han");
  return t("3+ han");
}

function hanLabel(yaku: Yaku): string {
  if (yaku.isYakuman) return t("Yakuman");
  if (yaku.openValue === null) return t("{count} han, closed only", { count: yaku.closedValue });
  if (yaku.openValue < yaku.closedValue) return t("{count} han ({open} open)", { count: yaku.closedValue, open: yaku.openValue });
  return t("{count} han", { count: yaku.closedValue });
}

export function initManualCalculator(rules: Rules): void {
  let state = initialState();
  const yakuCheckboxes = new Map<string, { input: HTMLInputElement; note: HTMLElement; row: HTMLElement }>();
  const counterUpdaters: (() => void)[] = [];
  const hanMeter = create("div", "han-meter");

  /** A bar from 0 to 13 han with marks at the limits, filled to the hand's han. */
  function updateHanMeter(count: HanCount): void {
    const limits: [number, string][] = [
      [5, t("Mangan")],
      [6, t("Haneman")],
      [8, t("Baiman")],
      [11, t("Sanbaiman")],
      [13, t("Yakuman")],
    ];
    const han = count.yakumanCount > 0 ? 13 : Math.max(0, count.han);
    const track = create("div", "han-meter-track");
    const fill = create("span", `han-meter-fill${count.yakumanCount > 0 ? " han-meter-yakuman" : ""}`);
    fill.style.width = `${(Math.min(13, han) / 13) * 100}%`;
    track.append(fill);
    for (const [at, name] of limits) {
      const mark = create("span", `han-meter-mark${han >= at ? " han-meter-reached" : ""}`);
      mark.style.left = `${(at / 13) * 100}%`;
      mark.title = name;
      mark.append(create("span", "han-meter-mark-label", String(at)));
      track.append(mark);
    }
    const next = limits.find(([at]) => at > han);
    const reached = [...limits].reverse().find(([at]) => han >= at);
    const text =
      count.yakumanCount > 0
        ? t("Yakuman")
        : t("{han} han", { han }) +
          (reached ? ` · ${reached[1]}` : "") +
          (next ? ` · ${t("{count} more for {limit}", { count: next[0] - han, limit: next[1] })}` : "");
    hanMeter.replaceChildren(create("span", "han-meter-text", text), track);
    hanMeter.setAttribute("role", "img");
    hanMeter.setAttribute("aria-label", text);
  }

  const conditions = (): HandConditions => ({
    isOpen: state.isOpen,
    isDealer: state.isDealer,
    winType: state.winType,
  });

  /** The fu used for scoring: fixed by pinfu/chiitoitsu, otherwise the player's choice. */
  const currentFu = (): number => fixedFu([...state.selectedYaku], state.winType) ?? state.chosenFu;

  function buildYakuList(): void {
    const container = element("yaku-groups");
    const groups = new Map<string, Yaku[]>();
    for (const yaku of yakuList) {
      const name = groupName(yaku);
      groups.set(name, [...(groups.get(name) ?? []), yaku]);
    }
    for (const [name, members] of groups) {
      const details = create("details", "yaku-group");
      details.open = !members.every((yaku) => yaku.isYakuman);
      details.append(create("summary", "", name));
      // Each yaku is a chip to tap: its name and a han badge colored by value. The description
      // opens from the small ⓘ, so the list stays short.
      const chips = create("div", "yaku-chips");
      for (const yaku of members) {
        const item = create("div", "yaku-item");
        const row = create("label", `yaku-row yaku-tier-${yaku.isYakuman ? "ym" : Math.min(3, yaku.closedValue)}`);
        const input = create("input");
        input.type = "checkbox";
        input.addEventListener("change", () => toggleYaku(yaku, input.checked));
        const note = create("span", "yaku-note");
        row.append(input, create("span", "yaku-name", yakuDisplayName(yaku)), create("span", "yaku-han", hanLabel(yaku)));
        const description = create("p", "yaku-description", language() === "en" ? yaku.description : (YAKU_DESCRIPTIONS[yaku.id]?.[language() as "ja" | "ko" | "zh"] ?? yaku.description));
        description.hidden = true;
        const info = create("button", "yaku-info", "ⓘ");
        info.type = "button";
        info.setAttribute("aria-label", t("About {yaku}", { yaku: yakuDisplayName(yaku) }));
        info.setAttribute("aria-expanded", "false");
        info.addEventListener("click", () => {
          description.hidden = !description.hidden;
          info.setAttribute("aria-expanded", String(!description.hidden));
        });
        item.append(row, info, note, description);
        chips.append(item);
        yakuCheckboxes.set(yaku.id, { input, note, row });
      }
      details.append(chips);
      container.append(details);
    }
    // How many han the hand has so far, and how close it is to the next limit.
    container.after(hanMeter);
  }

  function toggleYaku(yaku: Yaku, checked: boolean): void {
    if (checked) {
      state.selectedYaku.add(yaku.id);
      // Choosing a yaku clears any yaku it can't be combined with.
      for (const other of yakuList) {
        if (yaku.excludes?.includes(other.id) || other.excludes?.includes(yaku.id)) {
          state.selectedYaku.delete(other.id);
        }
      }
    } else {
      state.selectedYaku.delete(yaku.id);
    }
    update();
  }

  /** Menzen tsumo follows from a closed tsumo, so it's set automatically. */
  function syncAutomaticYaku(): void {
    if (!state.isOpen && state.winType === "tsumo") {
      state.selectedYaku.add("menzen_tsumo");
    } else {
      state.selectedYaku.delete("menzen_tsumo");
    }
  }

  function updateYakuList(): void {
    for (const yaku of yakuList) {
      const { input, note, row } = yakuCheckboxes.get(yaku.id)!;
      const reason = unavailableReason(yaku, conditions(), rules);
      if (reason) {
        state.selectedYaku.delete(yaku.id);
      }
      const isAutomatic = yaku.id === "menzen_tsumo";
      input.checked = state.selectedYaku.has(yaku.id);
      input.disabled = reason !== null || isAutomatic;
      row.classList.toggle("unavailable", reason !== null);
      note.textContent = reason ? ` (${reason})` : isAutomatic ? ` (${t("set automatically for a closed tsumo")})` : "";
    }
  }

  function buildCounters(): void {
    const doraContainer = element("dora-counters");
    const tableContainer = element("table-counters");
    counterUpdaters.push(
      buildCounter(
        doraContainer,
        { label: t("Dora"), max: 20, get: () => state.dora.dora, set: (value) => (state.dora.dora = value) },
        update,
      ),
      buildCounter(
        doraContainer,
        {
          label: t("Red fives"),
          max: rules.redFives,
          get: () => state.dora.redFives,
          set: (value) => (state.dora.redFives = value),
        },
        update,
      ),
      buildCounter(
        doraContainer,
        {
          label: t("Ura dora (riichi only)"),
          max: 20,
          get: () => state.dora.uraDora,
          set: (value) => (state.dora.uraDora = value),
        },
        update,
      ),
      buildCounter(
        tableContainer,
        { label: t("Honba (repeat counters)"), max: 20, get: () => state.honba, set: (value) => (state.honba = value) },
        update,
      ),
      buildCounter(
        tableContainer,
        {
          label: t("Riichi sticks (incl. this hand's)"),
          max: 20,
          get: () => state.riichiSticks,
          set: (value) => (state.riichiSticks = value),
        },
        update,
      ),
    );
  }

  /** Fu as a grid of big buttons, like the Fu quiz. */
  function buildFuSelect(): void {
    const grid = element("fu-buttons");
    for (const fu of FU_OPTIONS) {
      const button = create("button", "fu-option", String(fu));
      button.type = "button";
      button.dataset.fu = String(fu);
      button.addEventListener("click", () => {
        state.chosenFu = fu;
        update();
      });
      grid.append(button);
    }
  }

  function updateFu(count: HanCount): void {
    const hint = element("fu-hint");
    const fixed = fixedFu([...state.selectedYaku], state.winType);
    if (fixed === null && state.chosenFu < DEFAULT_FU) {
      state.chosenFu = DEFAULT_FU;
    }
    for (const button of element("fu-buttons").querySelectorAll<HTMLButtonElement>("button")) {
      const fu = Number(button.dataset.fu);
      // 20 and 25 fu only happen with pinfu tsumo and chiitoitsu; pinfu and chiitoitsu fix the fu.
      button.disabled = fixed !== null ? fu !== fixed : fu < DEFAULT_FU;
      button.setAttribute("aria-pressed", String(fu === currentFu()));
    }

    if (count.yakumanCount > 0 || count.han >= 5) {
      hint.textContent = t("Fu doesn't change the score at 5 han or more.");
    } else if (state.selectedYaku.has("chiitoitsu")) {
      hint.textContent = t("Chiitoitsu is always 25 fu.");
    } else if (fixed !== null) {
      hint.textContent = state.winType === "tsumo" ? t("Pinfu is always {fu} fu on tsumo.", { fu: fixed }) : t("Pinfu is always {fu} fu on ron.", { fu: fixed });
    } else {
      hint.textContent = t("Not sure? Most hands are 30 or 40 fu. The Tiles tab works out fu for you.");
    }
  }

  function updateResult(count: HanCount): void {
    const resultBar = element("manual-result-bar");
    const breakdown = element("manual-breakdown");

    const nothingChosenYet = state.selectedYaku.size === 0 && count.lines.length === 0;
    if (nothingChosenYet) {
      showMessage(resultBar, "empty", t("Check the yaku in your hand to see the score."));
      breakdown.replaceChildren();
      return;
    }
    if (count.errors.length > 0) {
      showMessage(resultBar, "error", count.errors[0]);
      showBreakdown(breakdown, [[t("Fix these first"), count.errors]]);
      return;
    }

    const fu = currentFu();
    const result = calculateScore(
      { han: count.han, fu, yakumanCount: count.yakumanCount },
      { isDealer: state.isDealer, winType: state.winType, honba: state.honba, riichiSticks: state.riichiSticks },
      rules,
    );
    showScore(resultBar, scoreHeadline(count.han, fu, count.yakumanCount, result.limitName), result);
    showBreakdown(breakdown, [
      [count.yakumanCount > 0 ? t("Yakuman") : t("Han: {count}", { count: count.han }), count.lines],
      [t("Points"), result.steps],
    ]);
  }

  function update(): void {
    syncAutomaticYaku();
    updateYakuList();
    for (const updateCounter of counterUpdaters) {
      updateCounter();
    }
    const count = countHan([...state.selectedYaku], conditions(), state.dora, rules);
    updateFu(count);
    updateHanMeter(count);
    updateResult(count);
  }

  function bindRadio(name: string, apply: (value: string) => void): void {
    for (const input of document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)) {
      input.addEventListener("change", () => {
        apply(input.value);
        update();
      });
    }
  }

  function syncRadios(): void {
    const values: Record<string, string> = {
      seat: state.isDealer ? "dealer" : "non-dealer",
      "win-type": state.winType,
      hand: state.isOpen ? "open" : "closed",
    };
    for (const [name, value] of Object.entries(values)) {
      const input = document.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`);
      if (input) input.checked = true;
    }
  }

  buildYakuList();
  buildCounters();
  buildFuSelect();
  bindRadio("seat", (value) => (state.isDealer = value === "dealer"));
  bindRadio("win-type", (value) => (state.winType = value as WinType));
  bindRadio("hand", (value) => (state.isOpen = value === "open"));
  element("manual-reset").addEventListener("click", () => {
    state = initialState();
    syncRadios();
    update();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  update();
}
