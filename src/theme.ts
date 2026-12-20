/** Light, dark, or "auto" (follow the device) color theme, remembered in this browser. */

export type ThemeChoice = "auto" | "light" | "dark";

export const THEME_STORAGE_KEY = "riichi-companion-theme";
const THEMES: ThemeChoice[] = ["auto", "light", "dark"];
const prefersDark = window.matchMedia("(prefers-color-scheme: dark)");

export function savedTheme(): ThemeChoice {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return THEMES.includes(saved as ThemeChoice) ? (saved as ThemeChoice) : "auto";
  } catch {
    return "auto";
  }
}

/** The theme actually shown: the choice, or the device's setting when on Auto. */
export function resolveTheme(choice: ThemeChoice, deviceIsDark: boolean): "light" | "dark" {
  if (choice === "auto") return deviceIsDark ? "dark" : "light";
  return choice;
}

function applyTheme(choice: ThemeChoice): void {
  document.documentElement.dataset.theme = resolveTheme(choice, prefersDark.matches);
}

/** Wires up the theme menu in the header and keeps Auto in step with the device. */
export function initThemePicker(select: HTMLSelectElement): void {
  select.value = savedTheme();
  applyTheme(savedTheme());
  select.addEventListener("change", () => {
    const choice = select.value as ThemeChoice;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, choice);
    } catch {
      // Storage can be unavailable (e.g. private browsing); the theme still changes for this visit.
    }
    applyTheme(choice);
  });
  prefersDark.addEventListener("change", () => applyTheme(savedTheme()));
}
