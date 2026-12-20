/**
 * Starts the app. Many screens look up their text as soon as their code loads, so the chosen
 * language's translations load first (English needs nothing extra), then the app itself.
 */
import "./style.css";
import { loadTranslations } from "./i18n";

void loadTranslations()
  // If the translations can't load (e.g. offline), the app still starts, in English.
  .catch(() => undefined)
  .then(() => import("./app"));
