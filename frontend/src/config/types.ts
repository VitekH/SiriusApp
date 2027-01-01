export type Module = string;

export type ModuleRecord = {
  id: number;
  name: string;
  label: string
}

export const permissionLevel = {
  none: 0,
  read: 1,
  write: 2,
  delete: 3
} as const;

export const permissionLevelLabels = {
  [permissionLevel.none]: "Bez přístupu",
  [permissionLevel.read]: "Čtení",
  [permissionLevel.write]: "Úpravy",
  [permissionLevel.delete]: "Mazání",
} as const;

export type PermissionLevel =
(typeof permissionLevel)[keyof typeof permissionLevel];

export type Permissions = Record<Module, PermissionLevel>;

export type AuthUser = {
  id: number;
  first_name: string;
  last_name: string;
  nickname: string;
  username: string;
  member_id: number;
  group_leader: number | null;
  group_leader_name: string | null;
  permissions: Permissions;
};

export interface EventType {
  id: number;
  name: string;
  label: string;
}

export interface MeetingMember {
  id: number;
  first_name: string;
  last_name: string;
  nickname: string | null;
  group_id: number | null;
  attendance: boolean | null;
  excused: boolean | null;
  was_late: boolean | null;
  meeting_points: number | null;
}

export interface Meeting {
  id: number;
  title: string;
  start_date: string;
  end_date: string;
  type_id: number;
  members?: MeetingMember[];
}

export interface Group {
  id: number;
  name: string;
  is_kids: boolean;
  sort_order: number;
}

export type Transaction = {
  id: number;
  transaction_number: string | null;
  date: string;
  description: string;
  amount: number;
  account_id: number;
  type_id: number;
  paid_by: string | null;
  grant_funded: boolean;
  grant_amount: number;
  grant_measure: number | null;
  grant_description: string | null;
}

export type BankAccount = {
  id: number;
  name: string;
  label: string;
  balance: number;
}

export type DocumentType = {
  id: number;
  name: string;
  label: string;
}

export type GrantMeasure = {
  id: number;
  name: string;
  label: string;
}