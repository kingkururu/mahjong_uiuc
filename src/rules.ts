/**
 * Rule settings that change how hands are scored. Every part of the app reads
 * rules from here instead of hardcoding them, so other rule sets can be chosen.
 */
export interface Rules {
  /** 4 han 30 fu and 3 han 60 fu are rounded up to mangan (kiriage mangan). */
  kiriageMangan: boolean;
  /** Open tanyao counts as a yaku (kuitan). */
  kuitan: boolean;
  /** 13+ han from regular yaku and dora is a yakuman (kazoe yakuman). */
  kazoeYakuman: boolean;
  /** Several yakuman in one hand add up (e.g. tsuuiisou + daisangen = 2x yakuman). */
  multipleYakuman: boolean;
  /** Number of red fives in the set. */
  redFives: number;
  /** Points per honba counter, paid in total by the payers. */
  honbaPoints: number;
  /** Value of each riichi stick on the table, collected by the winner. */
  riichiStickPoints: number;
}

/** UIUC Riichi club rules. See PLAN.md. */
export const clubRules: Rules = {
  kiriageMangan: true,
  kuitan: true,
  kazoeYakuman: true,
  multipleYakuman: true,
  redFives: 3,
  honbaPoints: 300,
  riichiStickPoints: 1000,
};
