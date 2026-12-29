import { useEffect, useState } from "react";
import { formatISOToCzech } from "../config/utils";
import { useNavigate } from "react-router";
import "../css/Meetings.css";
import type { Meeting } from "../config/types";
import { useAuth } from "../auth/AuthContext";

export default function Meetings() {
  const { user } = useAuth();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [hasOlder, setHasOlder] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const navigate = useNavigate();

  const fetchMeetings = async (offset = 0) => {
    try {
      const params = new URLSearchParams({
        offset: String(offset),
      });

      const response = await fetch(`/api/database/meetings?${params}`, {
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error("Failed to fetch meetings");
      }

      const data: { meetings: Meeting[]; hasOlder: boolean } =
        await response.json();
      setHasOlder(data.hasOlder);

      setMeetings((prev) => [
        ...prev,
        ...data.meetings.filter(
          (meeting) => !prev.some((item) => item.id === meeting.id),
        ),
      ]);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMeetings();
  }, []);

  return (
    <div>
      <h1>Schůzky</h1>

      {loading && <p>Načítání...</p>}
      {!loading && (
        <table className="m-overview-table">
          <thead>
            <tr>
              <th>Název</th>
              <th>Datum</th>
              <th>Docházka</th>
              <th>Body</th>
            </tr>
          </thead>
          <tbody>
            {meetings.map((meeting) => (
              <tr
                key={meeting.id}
                onClick={() =>
                  navigate(`/schuzky/${meeting.id}`, { state: { meeting } })
                }
                className="m-clickable-row"
              >
                <td>{meeting.title}</td>
                <td>{formatISOToCzech(meeting.start_date)}</td>
                <td className="m-td-centered">
                  {meeting.members
                    ?.filter(
                      (member) =>
                        meeting.type_id == 2 ||
                        member.group_id == user?.group_leader,
                    )
                    .every((member) => member.attendance !== null)
                    ? "ANO"
                    : "NE"}
                </td>
                <td className="m-td-centered">
                  {meeting.members
                    ?.filter(
                      (member) =>
                        meeting.type_id == 2 ||
                        member.group_id == user?.group_leader,
                    )
                    .every((member) => member.meeting_points !== null)
                    ? "ANO"
                    : "NE"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!loading && hasOlder && (
        <button onClick={() => fetchMeetings(meetings.length)}>
          Načíst předchozí
        </button>
      )}
    </div>
  );
}
