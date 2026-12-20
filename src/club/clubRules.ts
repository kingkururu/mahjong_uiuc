/** The UIUC Riichi club's rules, translated from the club's post (original Chinese below). */
import { t } from "../i18n";

export interface RuleSection {
  title: string;
  rules: string[];
}

export const CLUB_RULE_SECTIONS: RuleSection[] = [
  {
    title: t("About the club"),
    rules: [
      t("Mainly Japanese riichi mahjong, with some Chinese Official (MCR) too."),
      t("No gambling."),
      t("Regular meetups every Friday at 6 pm in the Illini Union basement. Other times, arrange tables in the club's Discord or WeChat group."),
      t("A season runs from the morning instruction begins to the evening of the last day of final exams."),
      t("Play friendly. Getting angry over bad luck, personal attacks, spreading rumors, or slamming tiles is not welcome."),
    ],
  },
  {
    title: t("Scoring"),
    rules: [
      t("Hanchan (East and South rounds), 25,000 starting points. No West round extension."),
      t("Club points: final score ÷ 1000 − 25, plus placement points +45 / +5 / −15 / −35 for 1st to 4th."),
      t("Tied players share placement: their placement points are split evenly."),
      t("No busting: play continues even if someone goes below 0."),
      t("In South 4, the game continues whenever the dealer is tenpai or wins, whatever their placement."),
      t("After a draw in South 4, riichi sticks left on the table go to 1st place."),
      t("After each game, 1st place enters the result in the club system (ask a regular if you're not sure how). Someone checks the four scores add up to 100,000, or the system won't accept it. Report results in the Discord's ranked game results channel too."),
    ],
  },
  {
    title: t("Hand rules"),
    rules: [
      t("Three red fives (one each in man, pin, and sou)."),
      t("Kan dora is revealed immediately. Ippatsu, ura dora, and kan ura dora are all on."),
      t("Riichi is allowed even with no draws left, but not on the last discard (houtei)."),
      t("Atamahane: on a multiple ron, only the first player in turn order wins."),
      t("No abortive draws: no nine terminals (kyuushu kyuuhai), four winds, four riichi, or four kans. No kans are allowed after the fourth."),
      t("Pao (liability) for daisangen and daisuushii. No pao for a win off a kan replacement tile."),
      t("Atozuke (adding a yaku later) is allowed."),
      t("Kiriage mangan: 4 han 30 fu and 3 han 60 fu count as mangan. Kazoe (counted) yakuman is on."),
      t("No nagashi mangan."),
      t("No double yakuman for a single hand, but several yakuman in one hand stack."),
      t("Kokushi can't rob a closed kan."),
      t("At an exhaustive draw, waiting only on tiles that are all visible (karaten) still counts as tenpai, but a wait that can't exist because you hold all four copies doesn't. Even a bare single wait (hadaka tanki) may declare noten."),
    ],
  },
  {
    title: t("Calls and declarations"),
    rules: [
      t("Declare every chi, pon, kan, and win out loud."),
      t("Riichi must be declared out loud, and saying it makes it count. Beginner tables may accept any two of: saying it, turning the tile sideways, placing the stick."),
      t("A discard is final once it touches the river and is let go."),
      t("Once the next player has drawn a tile, set it beside their hand, and let go, the other players can no longer pon. The next player themselves can no longer chi, pon, kan, or win once their hand touches the wall."),
      t("Mixing up tsumo and ron is not penalized if it's corrected when pointed out and doesn't affect the game."),
      t("After a hand, the winner pushes their tiles in before shuffling starts. Once tiles are pushed in, that hand's score can't be disputed."),
    ],
  },
  {
    title: t("Penalties"),
    rules: [
      t("Cheating only counts if caught in the act."),
      t("False win, false riichi, or knocking down the wall so it can't be fully restored after a hand is revealed: 3,000 points to each other player (chonbo). The hand is replayed with no other payments."),
      t("Wrong tile count, a mistaken call, or a swap call (kuikae, including suji-kuikae): that player can't call or win for the rest of the hand, and counts as noten at a draw."),
      t("Any rule can be changed for a table only if all four players agree."),
    ],
  },
];

export const CLUB_RULES_ORIGINAL = `欢迎各位新朋友来到UIUC麻将社，希望大家能友好交流，雀力日进！以日麻为主，兼顾国标。
严禁赌博
固定时间每周五6pm活动，其他时间请在discord/微信群里约桌，每局结束后记得在discord群里（ranked game results）报点
地点：Illini union 地下室
每赛季从instruction begins那一天早上开始，end of final exams日晚上截止
总排名链接（https://uiucriichi.web.illinois.edu/）
赛后一位负责把比分录入系统（不会使用的可以问老成员）。同时一位负责检查四家点数合计是否为100000点，若不是，系统将无法录入

点数计算规则
最终点数/1000 - 25 = 素点pt
顺位pt：一位+45、二位+5、三位-15、四位-35
允许多家完场时同分，同分则平分顺位pt

请务必和气打牌，不要出现仅因为运气不好就红温、人身攻击、造谣甚至于摔牌砸东西等行为，我社不欢迎控制不了自己情绪的成年人
每局结束后由和牌者把牌推掉后再开始洗牌，一旦推掉，不再追究上一把的点数。

关于出老千：被抓现行才算
打出牌接触牌河并脱手后即不可收回，立直一定要发声，发声即成立（新手桌可放宽至：发声/横置/放点棒这三样里完成两样即成立）。自摸/荣和报反了经提醒改正并不影响牌局的，不追究。
诈和/诈立被发现/开牌后炸山至不可完全恢复，罚3000all，本局重打且不进行任何结算
大/小相公，吃碰杠和误发声，食替、筋食替 罚本局不可鸣牌/和牌，流局算没有听牌
关于吃碰杠/和牌：一定要发声！当下家摸牌并把牌放在自己手牌右侧/上方并脱手后，对家上家即不可再碰。对于下家，一旦手接触牌山，则不准吃碰杠和了。

除非场上四人一致同意改规则，否则默认用以下规则：
半庄战，每家起手25000
三赤
有杠宝即开
有一发、里宝和杠里宝
允许无自摸巡立直，但不能用河底牌立直
有头跳
无中途流局(九种九牌、四风连打、四家立直、四杠散了)
四杠后不允许再杠牌
有大三元、大四喜包牌，无包杠
可以后付
有切上满贯、累计役满
无流局满贯
无双倍役满，有复合役满
国士不可抢暗杠
南四流局结束场上的立直棒给一位
空听算听牌但是虚听不算
裸单骑也可报未听
无击飞 南四庄家听牌/和牌就继续
无西入`;
