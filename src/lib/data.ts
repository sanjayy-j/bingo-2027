import "server-only";
import { notFound } from "next/navigation";
import type { Difficulty } from "./game/card";
import type { Counter } from "./game/counter";
import { createClient } from "./supabase/server";

export type CardStatus = "none" | "draft" | "locked";

export type GroupName = { id: string; name: string };

export type GroupSummary = { id: string; name: string; memberCount: number; cardStatus: CardStatus };

export type GroupOverview = {
  id: string;
  name: string;
  inviteCode: string;
  lockDeadline: string;
  endsAt: string;
  isOwner: boolean;
  isOver: boolean;
  requestsToAnswer: number;
  members: { id: string; displayName: string; isMe: boolean; cardStatus: CardStatus }[];
};

export type SavedGoal = Counter & {
  id: string;
  text: string;
  difficulty: Difficulty;
  position: number;
  isPrivate: boolean;
  hiddenFrom: string[];
  hasPendingEdit: boolean;
};

export type MyCard = {
  groupName: string;
  lockDeadline: string;
  endsAt: string;
  status: CardStatus;
  /** Every group that uses this card. */
  groups: GroupName[];
  goals: SavedGoal[];
};

/** A goal on a locked card. The words are missing if it is a friend's private goal. */
export type PlayedGoal = Counter & {
  id: string;
  text: string | null;
  difficulty: Difficulty;
  position: number;
  /** Hidden from everyone, or from you on a friend's card. */
  isPrivate: boolean;
  /** The groups your own goal is hidden from. Always empty on a friend's card. */
  hiddenFrom: string[];
  /** On a repeating counter, how many weeks or months have reached the number of times. */
  progress: number;
  /** This week or month, and the one before it if the game had started. */
  periods: { startsOn: string; count: number }[] | null;
  completedAt: string | null;
  note: string | null;
  /** Where the photo is stored. Open it at /proof/<photo>. */
  photo: string | null;
  hasPendingEdit: boolean;
  /** About this completion. Missing if no one challenged it. */
  challenge: "open" | "accepted" | null;
  challengeGroupId: string | null;
};

export type PlayerCard = {
  groupName: string;
  playerName: string;
  isMine: boolean;
  isOver: boolean;
  status: CardStatus;
  /** Every group that uses this card. Empty on a friend's card. */
  groups: GroupName[];
  goals: PlayedGoal[];
  lines: { squares: number[]; done: number }[];
};

export type OwnCard = {
  id: string;
  status: "draft" | "locked";
  goals: number;
  goalsDone: number;
  lines: number;
  groups: GroupName[];
  /** Goals hidden from some of its groups, but not from all. */
  hiddenFromSome: number;
  /** One of its games has ended, so it cannot change or be used elsewhere. */
  isOver: boolean;
};

export type Standing = {
  id: string;
  displayName: string;
  isMe: boolean;
  cardStatus: CardStatus;
  /** Missing until the card is locked. */
  place: number | null;
  lines: number;
  oneAway: number;
  goalsDone: number;
  difficulty: number;
};

export type EditRequest = {
  id: string;
  playerName: string;
  isMine: boolean;
  status: "pending" | "approved" | "rejected" | "cancelled";
  difficulty: Difficulty;
  isPrivate: boolean;
  oldText: string | null;
  newText: string | null;
  oldTarget: number | null;
  newTarget: number | null;
  oldTimes: number | null;
  newTimes: number | null;
  oldPer: Counter["per"];
  newPer: Counter["per"];
  approvals: number;
  needed: number;
  myVote: boolean | null;
};

export type Challenge = {
  id: string;
  status: "open" | "accepted" | "rejected";
  reason: string;
  createdAt: string;
  challengerName: string;
  isChallenger: boolean;
  playerId: string;
  playerName: string;
  isMyGoal: boolean;
  difficulty: Difficulty;
  isPrivate: boolean;
  text: string | null;
  note: string | null;
  photo: string | null;
  accepts: number;
  rejects: number;
  /** Everyone except the owner of the goal. */
  voters: number;
  myVote: boolean | null;
};

export type Activity = {
  cardId: string;
  kind: "goal" | "line" | "card";
  /** The square of a goal, or the number of a line. */
  slot: number;
  at: string;
  playerId: string;
  playerName: string;
  isMe: boolean;
  difficulty: Difficulty | null;
  isPrivate: boolean;
  text: string | null;
  note: string | null;
  photo: string | null;
  reactions: { emoji: string; count: number; mine: boolean }[];
};

export type Moment = {
  moment: "first-goal" | "first-line" | "favourite";
  kind: "goal" | "line";
  slot: number;
  at: string;
  playerName: string;
  isMe: boolean;
  text: string | null;
  reactions: number | null;
};

export type Results = { name: string; endsAt: string; standings: Standing[]; moments: Moment[] };

export type InvitePreview = { groupId: string; name: string; memberCount: number; isMember: boolean };

const isId = (value: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

async function read<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(name, args);
  // 42501 means signed out or not in this group. Both look like a missing page.
  if (error?.code === "42501") notFound();
  if (error) throw new Error(`Could not load ${name}: ${error.message}`);
  return data as T;
}

async function readGroup<T>(name: string, groupId: string): Promise<T> {
  if (!isId(groupId)) notFound();
  return read<T>(name, { p_group: groupId });
}

export const getProfile = () => read<{ id: string; displayName: string }>("my_profile");
export const getGroups = () => read<GroupSummary[]>("my_groups");
export async function getGroup(id: string): Promise<GroupOverview> {
  const group = await readGroup<Omit<GroupOverview, "isOver">>("group_overview", id);
  return { ...group, isOver: new Date(group.endsAt) < new Date() };
}
/** Only available once the game is over. */
export const getResults = (id: string) => readGroup<Results>("group_results", id);
export const getMyCard = (id: string) => readGroup<MyCard>("my_card", id);
export const getMyCards = () => read<OwnCard[]>("my_cards");
export const getLeaderboard = (id: string) => readGroup<Standing[]>("leaderboard", id);
/** A locked card, your own unless another player is given. */
export async function getPlayerCard(id: string, player?: string) {
  if (!isId(id) || (player !== undefined && !isId(player))) notFound();
  return read<PlayerCard>("player_card", { p_group: id, p_player: player ?? null });
}

/** The squares to fill in on a small picture of a card. Nothing if it is not locked or cannot be read. */
export async function getDoneSquares(groupId: string, player?: string): Promise<Set<number>> {
  const card = await getPlayerCard(groupId, player).catch(() => null);
  return new Set(card?.goals.filter((g) => g.completedAt).map((g) => g.position));
}
/** The finished squares of every player whose card is locked. */
export async function getBoards(groupId: string, standings: Standing[]): Promise<Map<string, Set<number>>> {
  const playing = standings.filter((p) => p.place !== null);
  return new Map(await Promise.all(playing.map(async (p) => [p.id, await getDoneSquares(groupId, p.id)] as const)));
}
/** The same for your own card. A draft shows the goals added so far. */
export async function getOwnSquares(card: OwnCard): Promise<Set<number>> {
  const group = card.groups[0].id;
  if (card.status === "locked") return getDoneSquares(group);
  return new Set((await getMyCard(group).catch(() => null))?.goals.map((g) => g.position));
}
export const getRequests = (id: string) => readGroup<EditRequest[]>("group_requests", id);
export const getChallenges = (id: string) => readGroup<Challenge[]>("group_challenges", id);
export async function getActivity(id: string, limit: number) {
  if (!isId(id)) notFound();
  return read<Activity[]>("group_activity", { p_group: id, p_limit: limit });
}
/** Changes whenever a page about this group would look different. */
export const getVersion = (id: string) => readGroup<string>("group_version", id);
export const getInvite = (code: string) => read<InvitePreview | null>("invite_preview", { p_code: code });
