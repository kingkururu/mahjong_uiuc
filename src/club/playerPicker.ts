/**
 * A searchable player list. Used instead of the browser's built-in suggestions (<datalist>),
 * which some browsers cut short, hiding names that sort last (e.g. Chinese names).
 */
import { t } from "../i18n";
import { create } from "../ui";
import { loadPinyin, nameMatches } from "./nameSearch";

export interface PickerPlayer {
  id: string;
  name: string;
  games: number;
}

export interface PlayerPickerOptions {
  players: PickerPlayer[];
  /** Accessible name for the search box. */
  label: string;
  placeholder: string;
  /** Text shown in the box (e.g. the currently selected player's name). */
  initialText?: string;
  onSelect: (player: PickerPlayer) => void;
  /** Called as the text changes, for boxes that also accept names not in the list. */
  onTextChange?: (text: string) => void;
}

/** Players whose name (or its pinyin) contains `query`, most active first. */
export function filterPlayers(players: PickerPlayer[], query: string): PickerPlayer[] {
  return players
    .filter((player) => nameMatches(player.name, query))
    .sort((first, second) => second.games - first.games || first.name.localeCompare(second.name));
}

let pickerCount = 0;

export function playerPicker(options: PlayerPickerOptions): HTMLElement {
  const listId = `player-picker-${++pickerCount}`;
  const wrapper = create("div", "player-picker");
  const input = create("input");
  input.type = "text";
  input.autocomplete = "off";
  input.placeholder = options.placeholder;
  input.title = t("Type any part of a name. Chinese names can be typed in pinyin, e.g. jiayu or jyd for 甲鱼爹.");
  input.value = options.initialText ?? "";
  input.setAttribute("aria-label", options.label);
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", listId);
  input.setAttribute("aria-expanded", "false");
  const list = create("ul", "player-picker-list");
  list.id = listId;
  list.setAttribute("role", "listbox");
  list.hidden = true;
  wrapper.append(input, list);

  let matches: PickerPlayer[] = [];
  let activeIndex = -1;

  function choose(player: PickerPlayer): void {
    input.value = player.name;
    close();
    options.onSelect(player);
  }

  function highlight(index: number): void {
    activeIndex = index;
    [...list.children].forEach((item, itemIndex) => item.setAttribute("aria-selected", String(itemIndex === index)));
    const active = list.children[index];
    if (active) {
      input.setAttribute("aria-activedescendant", active.id);
      active.scrollIntoView({ block: "nearest" });
    }
  }

  /** Shows the list: everyone (`showAll`, when tapping into a box holding a chosen name) or matches for what's typed. */
  function open(showAll: boolean): void {
    matches = filterPlayers(options.players, showAll ? "" : input.value);
    list.replaceChildren(
      ...(matches.length === 0
        ? [create("li", "player-picker-empty", t("No players match"))]
        : matches.map((player, index) => {
            const item = create("li", "player-picker-item");
            item.id = `${listId}-${index}`;
            item.setAttribute("role", "option");
            item.append(create("span", "player-picker-name", player.name), create("span", "player-picker-games", `${player.games} game${player.games === 1 ? "" : "s"}`));
            // pointerdown (not click) so choosing happens before the box loses focus and closes the list.
            item.addEventListener("pointerdown", (event) => {
              event.preventDefault();
              choose(player);
            });
            return item;
          })),
    );
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    activeIndex = -1;
  }

  function close(): void {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  input.addEventListener("focus", () => {
    input.select();
    open(true);
    // Pinyin matching needs the dictionary; once it's here, redo the list if it's still showing typed matches.
    void loadPinyin().then(() => {
      if (!list.hidden && input.value !== "" && document.activeElement === input) open(false);
    });
  });
  input.addEventListener("input", () => {
    options.onTextChange?.(input.value);
    open(false);
  });
  input.addEventListener("blur", close);
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (list.hidden) open(true);
      highlight(Math.min(matches.length - 1, activeIndex + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      highlight(Math.max(0, activeIndex - 1));
    } else if (event.key === "Enter" && !event.isComposing) {
      // isComposing: Enter that finishes typing Chinese/Korean with an input method shouldn't pick a player.
      const player = matches[activeIndex] ?? (matches.length === 1 ? matches[0] : undefined);
      if (player) {
        event.preventDefault();
        choose(player);
      }
    } else if (event.key === "Escape") {
      close();
    }
  });
  return wrapper;
}
