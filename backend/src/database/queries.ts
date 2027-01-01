import { db } from "../database/index.js";
import type { RunResult } from "better-sqlite3";

type DatabaseUser = {
  id: number;
  member_id: number;
  username: string;
  password_hash: string;
};

type User = {
  id: number;
  username: string;
  member_id: number;
  first_name: string;
  last_name: string;
  nickname: string | null;
  group_leader: number | null;
  group_leader_name: string | null;
  permissions: Record<string, number>;
};

type Permission = {
  name: string;
  value: number;
};

type Permissions = Record<string, number>;

export type DatabaseEvent = {
  id: number;
  start_date: string;
  end_date: string;
  type: string;
  title: string;
  is_canceled: boolean;
};

type MeetingDb = {
  id: number;
  title: string;
  start_date: string;
  end_date: string;
  type_id: number;
};

type MeetingMember = {
  id: number;
  first_name: string;
  last_name: string;
  nickname: string | null;
  group_id: number | null;
  attendance: boolean | null;
  excused: boolean | null;
  was_late: boolean | null;
  meeting_points: number | null;
};

type Group = {
  id: number;
  name: string;
  is_kids: boolean;
  sort_order: number;
};

type Transaction = {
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
  grant_description: string | null;
  grant_measure: number | null;
  only_treasury: boolean;
};

export function getUserByUsername(username: string): DatabaseUser | undefined {
  return db
    .prepare(
      `
    SELECT id, member_id, username, password_hash
    FROM users
    WHERE username = ?
  `,
    )
    .get(username) as DatabaseUser | undefined;
}

export function getUserById(id: number): User | undefined {
  return db
    .prepare(
      `
        SELECT
            users.id,
            users.username,
            users.member_id,
            members.first_name,
            members.last_name,
            members.nickname,
            members.group_leader,
            groups.name AS group_leader_name
        FROM users
        JOIN members ON users.member_id = members.id
        LEFT JOIN groups ON members.group_leader = groups.id
        WHERE users.id = ?
    `,
    )
    .get(id) as User | undefined;
}

export function getPermissionsById(id: number): Permissions {
  const rows = db
    .prepare(
      `
            SELECT modules.name, user_permissions.value
            FROM user_permissions
            JOIN modules ON modules.id = user_permissions.module_id
            WHERE user_permissions.user_id = ?
    `,
    )
    .all(id) as Permission[];

  return Object.fromEntries(rows.map(({ name, value }) => [name, value]));
}

export function updatePasswordById(
  id: number,
  passwordHash: string,
): RunResult {
  const updatePassword = db.prepare(
    `
        UPDATE users
        SET password_hash = ?
        WHERE id = ?
    `,
  );
  return updatePassword.run(passwordHash, id);
}

export function getEventsBySchoolYear(startYear: number): DatabaseEvent[] {
  const startDate = `${startYear}-09-01`;
  const endDate = `${startYear + 1}-08-31`;

  const events = db
    .prepare(
      `
    SELECT *
    FROM events
    WHERE start_date >= ?
      AND end_date <= ?
    ORDER BY start_date ASC
  `,
    )
    .all(startDate, endDate) as DatabaseEvent[];

  return events.map((event) => ({
    ...event,
    is_canceled: Boolean(event.is_canceled),
  }));
}

export function getMeetings(offset = 0) {
  const meetings = db
    .prepare(
      `
        SELECT
            events.id,
            events.title,
            events.start_date,
            events.end_date,
            events.type_id
        FROM events
        WHERE events.type_id IN (1, 2)
            AND events.start_date <= date('now')
            AND events.is_canceled = 0
        ORDER BY events.start_date DESC, events.id DESC
        LIMIT 4 OFFSET ?
    `,
    )
    .all(offset) as MeetingDb[];

  return {
    meetings: meetings.slice(0, 3),
    hasOlder: meetings.length > 3,
  };
}

export function getMeetingById(eventId: number) {
  return db
    .prepare(
      `
    SELECT
        events.id,
        events.title,
        events.start_date,
        events.end_date,
        events.type_id
    FROM events
    WHERE events.id = ?
      AND events.is_canceled = 0
      AND events.type_id IN (1, 2)
  `,
    )
    .get(eventId) as MeetingDb | undefined;
}

export function getMeetingDetails(eventId: number) {
  const members = db
    .prepare(
      `
        SELECT
            members.id,
            members.first_name,
            members.last_name,
            members.nickname,
            members.group_id,
            event_attendance.attendance,
            event_attendance.excused,
            event_attendance.was_late,
            event_points.meeting_points
        FROM members
        JOIN events ON events.id = ?
        JOIN groups ON groups.id = members.group_id
        LEFT JOIN event_attendance
            ON event_attendance.member_id = members.id
            AND event_attendance.event_id = events.id
        LEFT JOIN event_points
            ON event_points.member_id = members.id
            AND event_points.event_id = events.id
        WHERE members.is_active = 1
            AND groups.is_kids = 1
            AND events.type_id IN (1,2)
    `,
    )
    .all(eventId) as MeetingMember[];
  return members.map((member) => ({
    ...member,
    attendance: member.attendance === null ? null : Boolean(member.attendance),
    excused: member.excused === null ? null : Boolean(member.excused),
    was_late: member.was_late === null ? null : Boolean(member.was_late),
  }));
}

export function getGroups() {
  const groups = db
    .prepare(
      `
        SELECT
            groups.id,
            groups.name,
            groups.is_kids,
            groups.sort_order
        FROM groups
        ORDER BY groups.sort_order
    `,
    )
    .all() as Group[];
  return groups.map((group) => ({
    ...group,
    is_kids: Boolean(group.is_kids),
  }));
}

export function getDocumentTypes() {
  return db
    .prepare(
      `
        SELECT *
        FROM document_types
        ORDER BY id ASC
    `,
    )
    .all() as { id: number; name: string; label: string }[];
}

export function getBankAccounts() {
  return db
    .prepare(
      `
        SELECT *
        FROM bank_accounts
        ORDER BY id ASC
    `,
    )
    .all() as { id: number; name: string; label: string; balance: number }[];
}

export function getGrantMeasures() {
  return db
    .prepare(
      `
        SELECT *
        FROM grant_measures
        ORDER BY id ASC
    `,
    )
    .all() as { id: number; name: string; label: string }[];
}

export function meetingExists(eventId: number): boolean {
  const meeting = db
    .prepare(
      `
        SELECT events.id
        FROM events
        JOIN event_types ON events.type_id = event_types.id
        WHERE events.id = ?
          AND event_types.id IN (1,2)
          AND events.is_canceled = 0
    `,
    )
    .get(eventId);

  return meeting !== undefined;
}

// Returns list of member ids that user can edit
export function getEditableMeetingMembers(
  eventId: number,
  groupId: number | null,
): number[] {
  const members = db
    .prepare(
      `
        SELECT members.id
        FROM members
        JOIN groups ON groups.id = members.group_id
        JOIN events ON events.id = ?
        WHERE members.is_active = 1
            AND groups.is_kids = 1
            AND events.is_canceled = 0
            AND events.type_id IN (1, 2)
            AND (
                events.type_id = 2
                OR (
                    events.type_id = 1
                    AND members.group_id = ?
                )
            )
    `,
    )
    .all(eventId, groupId) as { id: number }[];

  return members.map((member) => member.id);
}

export function getTransactions(limit: number, offset: number, grant_funded: boolean | null, only_treasury: boolean | null) {
  const transactions = db
    .prepare(
      `SELECT *
       FROM transactions
       WHERE (? IS NULL OR grant_funded = ?)
         AND (? IS NULL OR only_treasury = ?)
       ORDER BY date DESC, id DESC
       LIMIT ? OFFSET ?`,
    )
    .all(
      grant_funded === null ? null : Number(grant_funded),
      grant_funded === null ? null : Number(grant_funded),
      only_treasury === null ? null : Number(only_treasury),
      only_treasury === null ? null : Number(only_treasury),
      limit + 1,
      offset,
    ) as Transaction[];
  
  return {
    transactions: transactions.slice(0, limit).map((transaction) => ({
      ...transaction,
      grant_funded: Boolean(transaction.grant_funded),
      only_treasury: Boolean(transaction.only_treasury),
    })),
    hasMore: transactions.length > limit,
  };
}

export function updateFinanceTransactions(
  transactions: Transaction[],
) {
  const update = db.prepare(`
    UPDATE transactions
    SET
      date = ?,
      description = ?,
      amount = ?,
      account_id = ?,
      type_id = ?,
      paid_by = ?,
      grant_funded = ?
    WHERE id = ?
  `);

  const updateMany = db.transaction(
    (transactions: Transaction[]) => {
      for (const transaction of transactions) {
        update.run(
          transaction.date,
          transaction.description,
          transaction.amount,
          transaction.account_id,
          transaction.type_id,
          transaction.paid_by,
          transaction.grant_funded ? 1 : 0,
          transaction.id,
        );
      }
    },
  );

  updateMany(transactions);
}

export function updateGrantsTransactions(
  transactions: Transaction[],
) {
  const update = db.prepare(`
    UPDATE transactions
    SET
      grant_description = ?,
      grant_amount = ?,
      grant_measure = ?
    WHERE id = ?
  `);

  const updateMany = db.transaction(
    (transactions: Transaction[]) => {
      for (const transaction of transactions) {
        update.run(
          transaction.grant_description,
          transaction.grant_amount,
          transaction.grant_measure,
          transaction.id,
        );
      }
    },
  );

  updateMany(transactions);
}

export function updateTreasuryTransactions(
  transactions: Transaction[],
): void {
  const update = db.prepare(`
    UPDATE transactions
    SET transaction_number = ?
    WHERE id = ?
  `);

  const updateMany = db.transaction(
    (transactions: Transaction[]) => {
      for (const transaction of transactions) {
        update.run(
          transaction.transaction_number,
          transaction.id,
        );
      }
    },
  );

  updateMany(transactions);
}