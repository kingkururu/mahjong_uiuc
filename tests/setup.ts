/** Tests use every translation without loading them the way the app does (see loadTranslations). */
import { useTranslations } from "../src/i18n";
import { UI_TEXT } from "../src/i18nText";

useTranslations(UI_TEXT);
