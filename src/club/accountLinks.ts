/**
 * Linking several club accounts that belong to the same person, so their games count as one player.
 * Each group is a list of player ids; the first id in a group stands for the whole group.
 */
import { summarizePlayer, type ClubPlayer, type ClubSemester } from "./clubData";

export type AccountGroups = string[][];

function groupOf(groups: AccountGroups, id: string): string[] | undefined {
  return groups.find((group) => group.includes(id));
}

/** Number of games where both accounts sat at the same table (so they can't be one person). */
export function gamesTogether(data: ClubSemester, firstId: string, secondId: string): number {
  return data.games.filter(
    (game) => game.seats.some((seat) => seat.playerId === firstId) && game.seats.some((seat) => seat.playerId === secondId),
  ).length;
}

/** Why two accounts can't be linked, or null if they can. Checks every account in both groups. */
export function linkProblem(data: ClubSemester, groups: AccountGroups, firstId: string, secondId: string): string | null {
  const firstGroup = groupOf(groups, firstId) ?? [firstId];
  const secondGroup = groupOf(groups, secondId) ?? [secondId];
  if (firstGroup.includes(secondId)) {
    return "Those accounts are already linked.";
  }
  for (const first of firstGroup) {
    for (const second of secondGroup) {
      const shared = gamesTogether(data, first, second);
      if (shared > 0) {
        const name = (id: string) => data.players.find((player) => player.id === id)?.name ?? id;
        return `${name(first)} and ${name(second)} played at the same table ${shared} time(s), so they can't be the same person.`;
      }
    }
  }
  return null;
}

/** Joins the groups containing the two accounts into one. */
export function linkAccounts(groups: AccountGroups, firstId: string, secondId: string): AccountGroups {
  const firstGroup = groupOf(groups, firstId) ?? [firstId];
  const secondGroup = groupOf(groups, secondId) ?? [secondId];
  const others = groups.filter((group) => group !== firstGroup && group !== secondGroup);
  return [...others, [...firstGroup, ...secondGroup]];
}

/** Takes one account out of its group; groups left with a single account disappear. */
export function unlinkAccount(groups: AccountGroups, id: string): AccountGroups {
  return groups
    .map((group) => group.filter((member) => member !== id))
    .filter((group) => group.length > 1);
}

/** The other accounts linked to this one (empty if none). */
export function linkedAccounts(groups: AccountGroups, id: string): string[] {
  return (groupOf(groups, id) ?? []).filter((member) => member !== id);
}

/**
 * The semester with each linked group shown as one player: seats use the group's first id and a
 * combined name like "jejudocarrot + JejudoCarrotWhiteOvO".
 */
const linkedCache = new WeakMap<ClubSemester, Map<string, ClubSemester>>();

export function applyAccountLinks(data: ClubSemester, groups: AccountGroups): ClubSemester {
  // Remember the combined copy so stats computed for it (also remembered) can be reused.
  const groupsKey = JSON.stringify(groups);
  const cache = linkedCache.get(data) ?? new Map<string, ClubSemester>();
  linkedCache.set(data, cache);
  let linked = cache.get(groupsKey);
  if (!linked) {
    linked = combineLinkedAccounts(data, groups);
    cache.set(groupsKey, linked);
  }
  return linked;
}

function combineLinkedAccounts(data: ClubSemester, groups: AccountGroups): ClubSemester {
  const playersById = new Map(data.players.map((player) => [player.id, player]));
  const replacement = new Map<string, { id: string; name: string }>();
  const combinedPlayers: ClubPlayer[] = [];

  for (const group of groups) {
    // Only accounts in this data; a group needs at least two of them to matter.
    const members = group.map((id) => playersById.get(id)).filter((player): player is ClubPlayer => player !== undefined);
    if (members.length < 2) continue;
    const id = members[0].id;
    const name = members.map((member) => member.name).join(" + ");
    for (const member of members) replacement.set(member.id, { id, name });
    const rank = [...new Set(members.map((member) => member.rank))].join(" / ");
    combinedPlayers.push(summarizePlayer(data.games, new Set(members.map((member) => member.id)), id, name, rank));
  }
  if (replacement.size === 0) return data;

  return {
    ...data,
    players: [...data.players.filter((player) => !replacement.has(player.id)), ...combinedPlayers],
    games: data.games.map((game) => ({
      ...game,
      seats: game.seats.map((seat) => {
        const combined = seat.playerId ? replacement.get(seat.playerId) : undefined;
        return combined ? { ...seat, playerId: combined.id, name: combined.name } : seat;
      }) as typeof game.seats,
    })),
  };
}
