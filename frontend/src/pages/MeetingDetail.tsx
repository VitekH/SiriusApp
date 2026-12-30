import { useEffect, useState } from "react";
import { useLocation, useParams } from "react-router";
import { permissionLevel, type Meeting, type Group } from "../config/types";
import { useAuth } from "../auth/AuthContext";
import { formatISOToCzech, selectContent } from "../config/utils";
import "../css/MeetingDetail.css";

function getAttendancePoints(
  attendance: boolean | null,
  excused: boolean | null,
  wasLate: boolean | null,
): number | null {
  if (attendance === null || excused === null || wasLate === null) {
    return null;
  }

  if (attendance && !wasLate) return 10;
  if (attendance && wasLate) return 8;
  if (!attendance && excused) return 5;
  if (!attendance && !excused) return 0;

  return null;
}

export default function MeetingDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const [meeting, setMeeting] = useState<Meeting | null>(
    location.state?.meeting ?? null,
  );
  const [databaseMeeting, setDatabaseMeeting] = useState<Meeting | null>(
    location.state?.meeting ?? null,
  );
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [groupShown, setGroupShown] = useState<number | null>(null);
  const [synced, setSynced] = useState<boolean>(true);
  const [invalidPoints, setInvalidPoints] = useState<Set<number>>(new Set());
  const kidsGroups = (groups ?? []).filter((group) => group.is_kids);
  const currentGroupIndex = kidsGroups.findIndex(
    (group) => group.id === groupShown,
  );
  const canEdit: boolean =
    (user?.permissions.meetings ?? permissionLevel.none) >=
    permissionLevel.write;

  // If loaded meeting data wasn't passed from previous page, load from database
  useEffect(() => {
    if (meeting) return;

    const fetchMeeting = async () => {
      const response = await fetch(`/api/database/meeting/${id}`, {
        credentials: "include",
      });

      if (!response.ok) return;

      const data = await response.json();
      setMeeting(data.meeting);
      setDatabaseMeeting(data.meeting);
    };

    fetchMeeting();
  }, [id, meeting]);

  // Compares meeting in db and current changes made, sets synced state
  useEffect(() => {
    if (!meeting) return;

    if (!databaseMeeting || meeting.id !== databaseMeeting.id) {
      setSynced(false);
      return;
    }

    const databaseMembers = new Map(
      databaseMeeting.members?.map((member) => [member.id, member]),
    );

    const isSynced =
      meeting.members?.length === databaseMembers.size &&
      meeting.members.every((member) => {
        const dbMember = databaseMembers.get(member.id);

        if (!dbMember) return false;

        return (
          member.attendance === dbMember.attendance &&
          member.excused === dbMember.excused &&
          member.was_late === dbMember.was_late &&
          member.meeting_points === dbMember.meeting_points
        );
      });

    setSynced(isSynced ?? false);
  }, [meeting, databaseMeeting]);

  // Gets groups and it's labels from database
  useEffect(() => {
    if (groups) return;

    async function fetchGroups() {
      const response = await fetch(`/api/database/get-groups/`, {
        credentials: "include",
      });

      if (!response.ok) return;

      const data = await response.json();
      setGroups(data);
    }

    fetchGroups();
  }, []);

  // Sets the group displayed by default
  useEffect(() => {
    if (!meeting) return;

    if (meeting.type_id === 2) {
      setGroupShown(kidsGroups[kidsGroups.length - 1]?.id ?? null);
    } else {
      setGroupShown(user?.group_leader ?? null);
    }
  }, [meeting?.id, user?.group_leader, groups]);

  const setMemberAttendance = (memberId: number, points: number) => {
    setMeeting((prev) => {
      if (!prev) return prev;

      return {
        ...prev,
        members: prev.members?.map((member) =>
          member.id === memberId
            ? {
                ...member,
                attendance: points >= 8,
                excused: points === 5,
                was_late: points === 8,
              }
            : member,
        ),
      };
    });
  };

  const setMemberPoints = (memberId: number, points: number | null) => {
    setMeeting((prev) => {
      if (!prev) return prev;

      return {
        ...prev,
        members: prev.members?.map((member) =>
          member.id === memberId
            ? { ...member, meeting_points: points }
            : member,
        ),
      };
    });
  };

  const handlePointsBlur = (
    event: React.FocusEvent<HTMLTableCellElement>,
    memberId: number,
  ) => {
    const value = event.currentTarget.textContent?.trim();
    if (value) {
      const valueNumber = Number(value);

      if (
        !Number.isInteger(valueNumber) ||
        valueNumber < 0 ||
        valueNumber > 10
      ) {
        event.currentTarget.classList.add("invalid");
        setInvalidPoints((prev) => new Set(prev).add(memberId));
        return;
      }
      event.currentTarget.textContent = String(valueNumber);
      setMemberPoints(memberId, valueNumber);
    } else {
      event.currentTarget.textContent = "";
      setMemberPoints(memberId, null);
    }

    event.currentTarget.classList.remove("invalid");
    setInvalidPoints((prev) => {
      const updated = new Set(prev);
      updated.delete(memberId);
      return updated;
    });
  };

  const changeGroup = (direction: -1 | 1) => {
    if (kidsGroups.length === 0) return;

    const nextIndex =
      currentGroupIndex === -1
        ? 0
        : Math.max(
            0,
            Math.min(currentGroupIndex - direction, kidsGroups.length - 1),
          );

    setGroupShown(kidsGroups[nextIndex].id);
  };

  const saveMeeting = async () => {
    if (!meeting || !databaseMeeting) return;
    const databaseMembers = new Map(
      databaseMeeting.members?.map((member) => [member.id, member]) ?? [],
    );
    // Filtering members with changed values
    const changedMembers =
      meeting.members?.filter((member) => {
        const databaseMember = databaseMembers.get(member.id);
        if (!databaseMember) return true;
        return (
          member.attendance !== databaseMember.attendance ||
          member.excused !== databaseMember.excused ||
          member.was_late !== databaseMember.was_late ||
          member.meeting_points !== databaseMember.meeting_points
        );
      }) ?? [];
    try {
      const response = await fetch("/api/database/save-meeting", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          eventId: meeting.id,
          members: changedMembers,
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP error: ${response.status}`);
      }
      setDatabaseMeeting(meeting);
      alert("Schůzka uložena");
    } catch (error) {
      console.error("Failed to svae events:", error);
    }
  };

  return (
    <>
      <h1>Zápis schůzky</h1>
      {!meeting && <p>Schůzka nenalezena.</p>}
      {meeting && (
        <>
          <h2>
            {meeting.title} {formatISOToCzech(meeting.start_date)}
          </h2>
          {canEdit && (
            <div className="md-submit-container">
              <button
                onClick={saveMeeting}
                disabled={synced || invalidPoints.size > 0}
              >
                Uložit schůzku
              </button>
              {!synced && (
                <span className="md-unsaved-label">Neuložené změny</span>
              )}
            </div>
          )}
          <div className="md-container">
            <table>
              <thead>
                <tr>
                  <th>Jméno</th>
                  <th>Docházka</th>
                  <th>Body</th>
                </tr>
              </thead>
              <tbody>
                {meeting.members
                  ?.filter((member) => member.group_id === groupShown)
                  .toSorted((a, b) =>
                    (a.nickname || a.first_name).localeCompare(
                      b.nickname || b.first_name,
                      "cs",
                    ),
                  )
                  .map((member) => (
                    <tr key={member.id}>
                      <td>{member.nickname || member.first_name}</td>

                      <td>
                        <div className="md-attendance-input-group">
                          <input
                            type="radio"
                            className="md-attendance-input"
                            name={`attendance-${member.id}`}
                            id={`attendance-${member.id}-0`}
                            checked={
                              getAttendancePoints(
                                member.attendance,
                                member.excused,
                                member.was_late,
                              ) === 0
                            }
                            disabled={
                              (groupShown !== user?.group_leader &&
                                meeting.type_id === 1) ||
                              !canEdit
                            }
                            onChange={() => {
                              setMemberAttendance(member.id, 0);
                              setMemberPoints(member.id, 0);
                            }}
                          />
                          <label
                            className="md-attendance-label"
                            htmlFor={`attendance-${member.id}-0`}
                          >
                            0
                          </label>
                          <input
                            type="radio"
                            className="md-attendance-input"
                            name={`attendance-${member.id}`}
                            id={`attendance-${member.id}-5`}
                            checked={
                              getAttendancePoints(
                                member.attendance,
                                member.excused,
                                member.was_late,
                              ) === 5
                            }
                            disabled={
                              (groupShown !== user?.group_leader &&
                                meeting.type_id === 1) ||
                              !canEdit
                            }
                            onChange={() => {
                              setMemberAttendance(member.id, 5);
                              setMemberPoints(member.id, 0);
                            }}
                          />
                          <label
                            className="md-attendance-label"
                            htmlFor={`attendance-${member.id}-5`}
                          >
                            5
                          </label>
                          <input
                            type="radio"
                            className="md-attendance-input"
                            name={`attendance-${member.id}`}
                            id={`attendance-${member.id}-8`}
                            checked={
                              getAttendancePoints(
                                member.attendance,
                                member.excused,
                                member.was_late,
                              ) === 8
                            }
                            disabled={
                              (groupShown !== user?.group_leader &&
                                meeting.type_id === 1) ||
                              !canEdit
                            }
                            onChange={() => setMemberAttendance(member.id, 8)}
                          />
                          <label
                            className="md-attendance-label"
                            htmlFor={`attendance-${member.id}-8`}
                          >
                            8
                          </label>
                          <input
                            type="radio"
                            className="md-attendance-input"
                            name={`attendance-${member.id}`}
                            id={`attendance-${member.id}-10`}
                            checked={
                              getAttendancePoints(
                                member.attendance,
                                member.excused,
                                member.was_late,
                              ) === 10
                            }
                            disabled={
                              (groupShown !== user?.group_leader &&
                                meeting.type_id === 1) ||
                              !canEdit
                            }
                            onChange={() => setMemberAttendance(member.id, 10)}
                          />
                          <label
                            className="md-attendance-label"
                            htmlFor={`attendance-${member.id}-10`}
                          >
                            10
                          </label>
                        </div>
                      </td>
                      <td
                        contentEditable={
                          canEdit &&
                          (groupShown == user?.group_leader ||
                            meeting.type_id === 2)
                        }
                        suppressContentEditableWarning
                        inputMode="numeric"
                        onBlur={(event) => handlePointsBlur(event, member.id)}
                        onFocus={(event) => selectContent(event.currentTarget)}
                      >
                        {member.meeting_points}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            <div>
              <button
                onClick={() => changeGroup(-1)}
                disabled={currentGroupIndex >= kidsGroups.length - 1}
              >
                &lt;
              </button>

              <span className="md-current-group">
                {kidsGroups.find((group) => group.id === groupShown)?.name ??
                  "—"}
              </span>

              <button
                onClick={() => changeGroup(1)}
                disabled={currentGroupIndex <= 0}
              >
                &gt;
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
