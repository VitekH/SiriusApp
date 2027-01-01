import { Router } from "express";
import { db } from "../database/index.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";
import {
  getEventsBySchoolYear,
  getMeetingDetails,
  getMeetingById,
  getMeetings,
  getGroups,
  meetingExists,
  getEditableMeetingMembers,
  getTransactions,
  getDocumentTypes,
  getBankAccounts,
  updateFinanceTransactions,
  updateTreasuryTransactions,
  getGrantMeasures,
  updateGrantsTransactions,
} from "../database/queries.js";
import type { DatabaseEvent } from "../database/queries.js";

const router = Router();

type Leader = {
  id: number;
  first_name: string;
  nickname: string | null;
  permissions: Record<string, number>;
};

interface MeetingMember {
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

interface Meeting {
  id: number;
  title: string;
  start_date: string;
  end_date: string;
  type_id: number;
  members?: MeetingMember[];
}

interface Group {
  id: number;
  name: string;
  is_kids: boolean;
  sort_order: number;
}

interface Transaction {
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
  only_treasury: boolean;
}

router.get(
  "/get-permissions",
  authenticate,
  authorize("database", 1),
  (req, res) => {
    try {
      const rows = db
        .prepare(
          `
            SELECT
                users.id,
                members.first_name,
                members.nickname,
                modules.id AS module_id,
                modules.name AS module_name,
                user_permissions.value AS permission
            FROM members
            JOIN users
                ON users.member_id = members.id
            LEFT JOIN user_permissions
                ON user_permissions.user_id = users.id
            LEFT JOIN modules
                ON modules.id = user_permissions.module_id
            ORDER BY members.id;
        `,
        )
        .all() as {
        id: number;
        first_name: string;
        nickname: string | null;
        module_id: string;
        module_name: string;
        permission: number | null;
      }[];

      const leaders = new Map<number, Leader>();

      for (const row of rows) {
        if (!leaders.has(row.id)) {
          leaders.set(row.id, {
            id: row.id,
            first_name: row.first_name,
            nickname: row.nickname,
            permissions: {},
          });
        }

        if (row.module_id !== null && row.permission !== null) {
          leaders.get(row.id)!.permissions[row.module_id] = row.permission;
        }
      }
      res.json(Array.from(leaders.values()));
    } catch (error) {
      console.error("Failed to fetch permissions:", error);
      res.status(500).json({ error: "Failed to fetch permissions." });
    }
  },
);

router.patch(
  "/update-permission",
  authenticate,
  authorize("database", 2),
  (req, res) => {
    const { memberId, moduleId, permission } = req.body;

    if (
      !Number.isInteger(memberId) ||
      !Number.isInteger(moduleId) ||
      !Number.isInteger(permission) ||
      permission < 0 ||
      permission > 3
    ) {
      return res.status(400).json({
        error: "Invalid permission data.",
      });
    }

    try {
      const result = db
        .prepare(
          `
            UPDATE user_permissions
            SET value = ?
            WHERE user_id = ?
                AND module_id = ?
        `,
        )
        .run(permission, memberId, moduleId);

      if (result.changes === 0) {
        db.prepare(
          `
                INSERT INTO user_permissions
                (user_id, module_id, value)
                VALUES (?, ?, ?)

            `,
        ).run(memberId, moduleId, permission);
      }

      return res.sendStatus(204);
    } catch (error) {
      console.error("Failed to update permission:", error);
      return res.status(500).json({
        error: "Failed to update permission.",
      });
    }
  },
);

router.get("/get-modules", authenticate, (req, res) => {
  try {
    const result = db
      .prepare(
        `
            SELECT
                id, name, label
            FROM modules
            ORDER BY id;
        `,
      )
      .all() as {
      id: number;
      name: string;
      label: string | null;
    }[];

    res.json(result);
  } catch (error) {
    console.error("Failed to fetch modules:", error);
    res.status(500).json({ error: "Failed to fetch modules." });
  }
});

router.get(
  "/get-event-types",
  authenticate,
  authorize("config", 1),
  (req, res) => {
    try {
      const result = db
        .prepare(
          `
            SELECT *
            FROM event_types
            ORDER BY id;
        `,
        )
        .all() as {
        id: number;
        name: string;
        label: string;
      }[];

      res.json(result);
    } catch (error) {
      console.error("Failed to fetch event types:", error);
      res.status(500).json({ error: "Failed to fetch event types." });
    }
  },
);

router.get("/get-events/:startYear", (req, res) => {
  try {
    const startYear = Number(req.params.startYear);
    if (!Number.isInteger(startYear) || startYear < 2020) {
      return res.status(400).json({ error: "Invalid school year." });
    }

    const events = getEventsBySchoolYear(startYear).map(
      (event: DatabaseEvent) => ({
        ...event,
        is_canceled: Boolean(event.is_canceled),
      }),
    );

    return res.json(events);
  } catch {
    return res.status(500).json({ error: "Failed to fetch events." });
  }
});

router.post(
  "/save-events",
  authenticate,
  authorize("database", 2),
  (req, res) => {
    try {
      const { schoolYear, eventDrafts: newEvents } = req.body;

      if (!Number.isInteger(schoolYear) || !Array.isArray(newEvents)) {
        return res.status(400).json({ error: "Invalid request data." });
      }

      const existingEvents: DatabaseEvent[] = getEventsBySchoolYear(schoolYear);

      const existingById = new Map(
        existingEvents.map((event) => [event.id, event]),
      );

      const insertEvent = db.prepare(
        `INSERT INTO events
        (start_date, end_date, type_id, title, is_canceled)
         VALUES (?, ?, ?, ?, ?)`,
      );

      const updateEvent = db.prepare(
        `UPDATE events
        SET start_date = ?, end_date = ?, type_id = ?, title = ?, is_canceled = ?
        WHERE id = ?`,
      );

      const deleteEvent = db.prepare(`DELETE FROM events WHERE id = ?`);

      const processedIds = new Set<number>();

      for (const event of newEvents) {
        if (event.id === undefined) {
          insertEvent.run(
            event.start_date,
            event.end_date,
            event.type_id,
            event.title,
            Number(event.is_canceled),
          );
          continue;
        }

        const existing = existingById.get(event.id);

        if (!existing || processedIds.has(event.id)) {
          throw new Error(`Invalid or duplicate event ID: ${event.id}`);
        }

        processedIds.add(event.id);

        updateEvent.run(
          event.start_date,
          event.end_date,
          event.type_id,
          event.title,
          Number(event.is_canceled),
          event.id,
        );
      }

      for (const event of existingEvents) {
        if (!processedIds.has(event.id)) {
          deleteEvent.run(event.id);
        }
      }
      return res.status(204).json({ message: "Events saved successfully." });
    } catch (error) {
      console.error("Error saving events:", error);
      return res.status(500).json({ error: "Failed to save events." });
    }
  },
);

router.get("/meetings", authenticate, authorize("meetings", 1), (req, res) => {
  try {
    const offset = Number(req.query.offset ?? 0);

    if (!Number.isInteger(offset) || offset < 0) {
      return res.status(400).json({ error: "Invalid offset" });
    }

    const data = getMeetings(offset);

    const meetings: Meeting[] = data.meetings;
    const hasOlder: boolean = data.hasOlder;

    meetings.forEach((meeting) => {
      meeting.members = getMeetingDetails(meeting.id);
    });

    res.json({ meetings, hasOlder });
  } catch (error) {
    console.error("Error fetching meetings:", error);
    res.status(500).json({ error: "Failed to fetch meetings" });
  }
});

router.get(
  "/meeting/:id",
  authenticate,
  authorize("meetings", 1),
  (req, res) => {
    const eventId = Number(req.params.id);

    if (!Number.isInteger(eventId) || eventId <= 0) {
      return res.status(400).json({ message: "Invalid meeting ID." });
    }

    try {
      const meeting: Meeting | undefined = getMeetingById(eventId);

      if (!meeting) {
        return res.status(404).json({ message: "Meeting not found." });
      }

      meeting.members = getMeetingDetails(meeting.id);

      return res.json({ meeting });
    } catch (error) {
      console.error("Error fetching meeting:", error);
      return res.status(500).json({ message: "Internal server error." });
    }
  },
);

router.get("/get-groups", authenticate, (req, res) => {
  try {
    const groups: Group[] = getGroups();
    return res.json(groups);
  } catch (error) {
    console.error("Error fetching groups:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
});

router.get("/get-document-types", authenticate, (req, res) => {
  try {
    const documentTypes: { id: number; name: string; label: string }[] =
      getDocumentTypes();
    return res.json(documentTypes);
  } catch (error) {
    console.error("Error fetching document types:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
});

router.get("/get-bank-accounts", authenticate, (req, res) => {
  try {
    const bankAccounts: {
      id: number;
      name: string;
      label: string;
      balance: number;
    }[] = getBankAccounts();
    return res.json(bankAccounts);
  } catch (error) {
    console.error("Error fetching bank accounts:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
});

router.get("/get-grant-measures", authenticate, (req, res) => {
  try {
    const grantMeasures: { id: number; name: string; label: string }[] =
      getGrantMeasures();
    return res.json(grantMeasures);
  } catch (error) {
    console.error("Error fetching grant measures:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
});

router.post(
  "/save-meeting",
  authenticate,
  authorize("meetings", 2),
  (req, res) => {
    try {
      const eventId = req.body.eventId;
      const members: MeetingMember[] = req.body.members;

      // Restrict incoming body based on these rules
      if (
        !Number.isInteger(eventId) ||
        members === undefined ||
        members.length === 0
      ) {
        return res.status(400).json({ error: "Pass valid meeting data." });
      }

      // Lookup in db whether the meeting exists
      if (!meetingExists(eventId)) {
        return res.status(404).json({
          error: "Meeting not found.",
        });
      }

      const allowedMemberIds = new Set(
        getEditableMeetingMembers(eventId, req.user.group_leader ?? null),
      );

      const submittedMemberIds = members.map((member) => member.id);

      // Reject duplicate member ids
      if (new Set(submittedMemberIds).size !== submittedMemberIds.length) {
        return res.status(400).json({
          error: "Duplicate members in request.",
        });
      }

      // Reject members that user cannot edit
      if (submittedMemberIds.some((id) => !allowedMemberIds.has(id))) {
        return res.status(403).json({
          error: "You are not allowed to edit these members.",
        });
      }

      // Check member's data
      const invalidMember = members.some(
        (member) =>
          !Number.isInteger(member.id) ||
          ![null, true, false].includes(member.attendance) ||
          ![null, true, false].includes(member.excused) ||
          ![null, true, false].includes(member.was_late) ||
          (member.meeting_points !== null &&
            (!Number.isInteger(member.meeting_points) ||
              member.meeting_points < 0 ||
              member.meeting_points > 10)),
      );

      if (invalidMember) {
        return res.status(400).json({
          error: "Invalid member data.",
        });
      }

      const saveAttendance = db.prepare(`
        INSERT INTO event_attendance (
            event_id,
            member_id,
            attendance,
            excused,
            was_late
        )
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(event_id, member_id)
        DO UPDATE SET
            attendance = excluded.attendance,
            excused = excluded.excused,
            was_late = excluded.was_late
      `);

      const savePoints = db.prepare(`
        INSERT INTO event_points (
            event_id,
            member_id,
            meeting_points
        )
        VALUES (?, ?, ?)
        ON CONFLICT(event_id, member_id)
        DO UPDATE SET
            meeting_points = excluded.meeting_points
      `);

      const saveMeetingTransaction = db.transaction(() => {
        for (const member of members) {
          saveAttendance.run(
            eventId,
            member.id,
            member.attendance === null ? null : Number(member.attendance),
            member.excused === null ? null : Number(member.excused),
            member.was_late === null ? null : Number(member.was_late),
          );

          savePoints.run(eventId, member.id, member.meeting_points);
        }
      });

      saveMeetingTransaction();
      return res.status(204).json({ message: "Meeting saved successfully." });
    } catch (error) {
      console.error("Error saving meeting:", error);
      return res.status(500).json({ error: "Failed to save meeting." });
    }
  },
);

router.get(
  "/get-transactions",
  authenticate,
  authorize("finance", 1),
  (req, res) => {
    try {
      const limit = req.query.limit === undefined ? 5 : Number(req.query.limit);
      const offset =
        req.query.offset === undefined ? 0 : Number(req.query.offset);
      const grant_funded =
        req.query.grant_funded === undefined
          ? null
          : req.query.grant_funded === "true";

      const only_treasury =
        req.query.only_treasury === undefined
          ? null
          : req.query.only_treasury === "true";

      if (
        !Number.isInteger(limit) ||
        limit <= 0 ||
        !Number.isInteger(offset) ||
        offset < 0
      ) {
        return res.status(400).json({ message: "Invalid limit or offset." });
      }

      const { transactions, hasMore } = getTransactions(
        limit,
        offset,
        grant_funded,
        only_treasury,
      );

      return res.json({ transactions, hasMore });
    } catch (error) {
      console.error("Error fetching transactions:", error);
      return res.status(500).json({ message: "Internal server error." });
    }
  },
);

router.put(
  "/update-finance-transactions",
  authenticate,
  authorize("finance", 2),
  (req, res) => {
    try {
      const transactions: Transaction[] = req.body;

      if (!Array.isArray(transactions) || transactions.length === 0) {
        return res.status(400).json({
          message: "Invalid transactions.",
        });
      }

      updateFinanceTransactions(transactions);

      return res.status(204).json({
        message: "Finance transactions updated successfully.",
      });
    } catch (error) {
      console.error("Error updating finance transactions:", error);

      return res.status(500).json({
        message: "Internal server error.",
      });
    }
  },
);

router.put(
  "/update-treasury-transactions",
  authenticate,
  authorize("treasury", 2),
  (req, res) => {
    try {
      const transactions: Transaction[] = req.body;

      if (!Array.isArray(transactions) || transactions.length === 0) {
        return res.status(400).json({
          message: "Invalid transactions.",
        });
      }

      updateTreasuryTransactions(transactions);

      return res.status(204).json({
        message: "Transaction numbers updated successfully.",
      });
    } catch (error) {
      console.error("Error updating transaction numbers:", error);

      return res.status(500).json({
        message: "Internal server error.",
      });
    }
  },
);

router.put(
  "/update-grants-transactions",
  authenticate,
  authorize("grants", 2),
  (req, res) => {
    try {
      const transactions: Transaction[] = req.body;

      if (!Array.isArray(transactions) || transactions.length === 0) {
        return res.status(400).json({
          message: "Invalid transactions.",
        });
      }

      for (const transaction of transactions) {
        if (transaction.grant_amount > transaction.amount) {
          return res.status(400).json({
            error: `Grant amount exceeds transaction amount for transaction ${transaction.id}.`,
          });
        }
      }

      updateGrantsTransactions(transactions);

      return res.status(204).json({
        message: "Grants transactions updated successfully.",
      });
    } catch (error) {
      console.error("Error updating grants transactions:", error);

      return res.status(500).json({
        message: "Internal server error.",
      });
    }
  },
);
export default router;
