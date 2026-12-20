/**
 * Translations of the app's English phrases, by language. Keys are the English text exactly as it
 * appears in the code; a phrase missing here shows in English. Chinese is Simplified.
 */
import { CALCULATOR_TEXT } from "./translations/calculators";
import { CLUB_TEXT } from "./translations/club";
import { JOURNAL_TEXT } from "./translations/journal";
import { LIVE_TEXT } from "./translations/live";
import { DEFENSE_TEXT } from "./translations/defense";
import { PUSH_FOLD_TEXT } from "./translations/pushFold";

type Dictionary = Record<string, string>;

const ja: Dictionary = {
  // Header and menus
  "UIUC Riichi Companion": "UIUC リーチ麻雀コンパニオン",
  "Club stats, a live score tracker, and your game log": "クラブ成績・ライブ点数記録・対局ログ",
  "Color theme": "配色",
  Language: "言語",
  Auto: "自動",
  Light: "ライト",
  Dark: "ダーク",
  Sections: "セクション",
  "Club stats": "クラブ成績",
  "My games": "自分の対局",
  "Live game": "ライブ対局",
  "Logged games": "対局ログ",
  "Score calculator": "点数計算",
  "Calculator tools": "計算ツール",
  "From tiles": "牌から",
  "From yaku": "役から",
  "Score chart": "点数表",
  "Winning tiles": "和了牌",
  "Yaku list": "役一覧",
  "App updated {time}. If a fix doesn't show yet, reload the page in a few minutes.": "アプリ更新：{time}。修正が反映されていない場合は、数分後に再読み込みしてください。",
  // Yaku list
  "Every yaku in Mahjong Soul ranked games ({count}), cheapest first. Tap a yaku to see an example hand and how the club and Mahjong Soul score it.":
    "雀魂の段位戦で使われる全ての役（{count}種）を安い順に並べています。役をタップすると、例の手牌とクラブ・雀魂での扱いが表示されます。",
  "Jump to": "移動",
  "Search, e.g. ittsu or dragon": "検索（例：一気通貫、ドラ）",
  "Search yaku": "役を検索",
  "No yaku match that search.": "該当する役がありません。",
  "How the club and Mahjong Soul rules differ": "クラブと雀魂のルールの違い",
  Both: "共通",
  Club: "クラブ",
  "Mahjong Soul": "雀魂",
  "Open tanyao counts (kuitan). 13+ han is a yakuman (kazoe). Different yakuman in one hand add up.":
    "喰いタンあり。13飜以上は数え役満。複数の役満は複合します。",
  "4 han 30 fu and 3 han 60 fu count as mangan (kiriage). No nagashi mangan. No double yakuman: those hands are 1×.":
    "4飜30符・3飜60符は満貫（切り上げ満貫）。流し満貫なし。ダブル役満なし（1倍）。",
  "No kiriage mangan. Nagashi mangan is a mangan. Four hands are double yakuman (2×).": "切り上げ満貫なし。流し満貫は満貫。4種の手はダブル役満（2倍）。",
  "1 han": "1飜",
  "2 han": "2飜",
  "3 han": "3飜",
  "Mangan and up": "満貫以上",
  Yakuman: "役満",
  "{count} han": "{count}飜",
  "{count} open": "副露{count}",
  "Closed only": "門前のみ",
  Mangan: "満貫",
  "Rules differ": "ルール差あり",
  Ron: "ロン",
  Tsumo: "ツモ",
  "with riichi": "立直あり",
  "winning tile last": "最後が和了牌",
  "calls after the hand": "副露は手牌の後",
  "Example hand": "例",
  "When it happens": "条件",
  "{count} yaku": "{count}種",
};

const ko: Dictionary = {
  "UIUC Riichi Companion": "UIUC 리치 마작 컴패니언",
  "Club stats, a live score tracker, and your game log": "클럽 통계, 실시간 점수 기록, 대국 기록",
  "Color theme": "색상 테마",
  Language: "언어",
  Auto: "자동",
  Light: "라이트",
  Dark: "다크",
  Sections: "섹션",
  "Club stats": "클럽 통계",
  "My games": "내 대국",
  "Live game": "실시간 대국",
  "Logged games": "대국 기록",
  "Score calculator": "점수 계산",
  "Calculator tools": "계산 도구",
  "From tiles": "패로 계산",
  "From yaku": "역으로 계산",
  "Score chart": "점수표",
  "Winning tiles": "화료패",
  "Yaku list": "역 목록",
  "App updated {time}. If a fix doesn't show yet, reload the page in a few minutes.": "앱 업데이트: {time}. 수정 사항이 보이지 않으면 몇 분 뒤 새로고침하세요.",
  "Every yaku in Mahjong Soul ranked games ({count}), cheapest first. Tap a yaku to see an example hand and how the club and Mahjong Soul score it.":
    "작혼 단위전의 모든 역({count}개)을 낮은 판수부터 보여 줍니다. 역을 누르면 예시 손패와 클럽·작혼에서의 점수가 나옵니다.",
  "Jump to": "바로 가기",
  "Search, e.g. ittsu or dragon": "검색 (예: 일기통관, 삼원패)",
  "Search yaku": "역 검색",
  "No yaku match that search.": "검색과 일치하는 역이 없습니다.",
  "How the club and Mahjong Soul rules differ": "클럽과 작혼 규칙의 차이",
  Both: "공통",
  Club: "클럽",
  "Mahjong Soul": "작혼",
  "Open tanyao counts (kuitan). 13+ han is a yakuman (kazoe). Different yakuman in one hand add up.":
    "쿠이탕 인정. 13판 이상은 헤아림 역만. 서로 다른 역만은 복합됩니다.",
  "4 han 30 fu and 3 han 60 fu count as mangan (kiriage). No nagashi mangan. No double yakuman: those hands are 1×.":
    "4판 30부·3판 60부는 만관(절상 만관). 유국만관 없음. 더블 역만 없음(1배).",
  "No kiriage mangan. Nagashi mangan is a mangan. Four hands are double yakuman (2×).": "절상 만관 없음. 유국만관은 만관. 4가지 손은 더블 역만(2배).",
  "1 han": "1판",
  "2 han": "2판",
  "3 han": "3판",
  "Mangan and up": "만관 이상",
  Yakuman: "역만",
  "{count} han": "{count}판",
  "{count} open": "울면 {count}",
  "Closed only": "멘젠 한정",
  Mangan: "만관",
  "Rules differ": "규칙 차이",
  Ron: "론",
  Tsumo: "쯔모",
  "with riichi": "리치",
  "winning tile last": "마지막이 화료패",
  "calls after the hand": "울은 패는 손패 뒤",
  "Example hand": "예시",
  "When it happens": "조건",
  "{count} yaku": "{count}개",
};

const zh: Dictionary = {
  "UIUC Riichi Companion": "UIUC 立直麻将助手",
  "Club stats, a live score tracker, and your game log": "俱乐部数据、实时计分和对局记录",
  "Color theme": "配色",
  Language: "语言",
  Auto: "自动",
  Light: "浅色",
  Dark: "深色",
  Sections: "栏目",
  "Club stats": "俱乐部数据",
  "My games": "我的对局",
  "Live game": "实时对局",
  "Logged games": "对局记录",
  "Score calculator": "算点",
  "Calculator tools": "计算工具",
  "From tiles": "按牌计算",
  "From yaku": "按役计算",
  "Score chart": "点数表",
  "Winning tiles": "和牌张",
  "Yaku list": "役种一览",
  "App updated {time}. If a fix doesn't show yet, reload the page in a few minutes.": "应用更新于 {time}。如果修改还没出现，请几分钟后刷新页面。",
  "Every yaku in Mahjong Soul ranked games ({count}), cheapest first. Tap a yaku to see an example hand and how the club and Mahjong Soul score it.":
    "雀魂段位场的全部役种（{count}种），从小到大排列。点开役种可查看示例手牌，以及俱乐部和雀魂的计分方式。",
  "Jump to": "跳转",
  "Search, e.g. ittsu or dragon": "搜索（例：一气通贯、三元牌）",
  "Search yaku": "搜索役种",
  "No yaku match that search.": "没有符合的役种。",
  "How the club and Mahjong Soul rules differ": "俱乐部与雀魂规则的不同",
  Both: "相同",
  Club: "俱乐部",
  "Mahjong Soul": "雀魂",
  "Open tanyao counts (kuitan). 13+ han is a yakuman (kazoe). Different yakuman in one hand add up.":
    "有食断。13番以上为累计役满。不同役满可以复合。",
  "4 han 30 fu and 3 han 60 fu count as mangan (kiriage). No nagashi mangan. No double yakuman: those hands are 1×.":
    "4番30符和3番60符算满贯（切上满贯）。无流局满贯。无双倍役满（按1倍）。",
  "No kiriage mangan. Nagashi mangan is a mangan. Four hands are double yakuman (2×).": "无切上满贯。流局满贯算满贯。四种牌型为双倍役满（2倍）。",
  "1 han": "1番",
  "2 han": "2番",
  "3 han": "3番",
  "Mangan and up": "满贯以上",
  Yakuman: "役满",
  "{count} han": "{count}番",
  "{count} open": "副露{count}",
  "Closed only": "限门前清",
  Mangan: "满贯",
  "Rules differ": "规则不同",
  Ron: "荣和",
  Tsumo: "自摸",
  "with riichi": "立直",
  "winning tile last": "最后一张为和牌",
  "calls after the hand": "副露在手牌后",
  "Example hand": "示例",
  "When it happens": "条件",
  "{count} yaku": "{count}种",
};

/** Per-screen tables of English → [Japanese, Korean, Chinese], merged into the dictionaries above. */
const TABLES: Record<string, [ja: string, ko: string, zh: string]>[] = [CALCULATOR_TEXT, LIVE_TEXT, JOURNAL_TEXT, CLUB_TEXT, PUSH_FOLD_TEXT, DEFENSE_TEXT];
for (const table of TABLES) {
  for (const [english, [inJapanese, inKorean, inChinese]] of Object.entries(table)) {
    ja[english] = inJapanese;
    ko[english] = inKorean;
    zh[english] = inChinese;
  }
}

export const UI_TEXT: Record<"ja" | "ko" | "zh", Dictionary> = { ja, ko, zh };
