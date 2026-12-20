import { useCallback, useEffect, useRef, useState } from "react";
import Alert from "antd/lib/alert";
import Button from "antd/lib/button";
import { getAssistanceVisits } from "../pages/api/assistance";
import { extractApiErrorMessage } from "../utils/api";
import { assistanceDate, assistanceTime, groupAssistanceByDate } from "../utils/assistanceDisplay";
import { fullName } from "../utils/voterDisplay";
import styles from "../styles/HouseholdAssistance.module.css";
import AssistanceItem from "./AssistanceItem";
import LocationLoader from "./LocationLoader";
import RecordAssistanceButton from "./RecordAssistanceButton";

function VisitHistory({ visits }) {
  const dates = groupAssistanceByDate(visits);

  return (
    <div className={styles.dates}>
      {[...dates].map(([date, day]) => (
        <article key={date} className={styles.dateCard}>
          <h4>{date}</h4>
          {day.map((visit) => (
            <div className={styles.visit} key={visit.id}>
              <div className={styles.visitHeader}>
                <time dateTime={visit.recorded_at}>{assistanceTime(visit.recorded_at)}</time>
                <span>Recorded by {visit.recorded_by_name}</span>
              </div>
              <ul className={styles.itemList}>
                {visit.items.map((item) => <AssistanceItem key={item.id}
                  name={item.assistance_name} recipient={item.recipient} quantity={item.quantity} amount={item.amount} />)}
              </ul>
            </div>
          ))}
        </article>
      ))}
    </div>
  );
}

export default function HouseholdAssistance({ household, onSessionError, onVisitSaved, children }) {
  const id = household.household_id;
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const pending = useRef(null);
  const head = household.members.find((member) => member.is_head);
  const householdName = head ? fullName(head) : `Household #${id}`;

  const loadHistory = useCallback(async (cursor) => {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setLoading(true);
    setError("");
    try {
      const { data } = await getAssistanceVisits(id, cursor, request.signal);
      if (request.signal.aborted) return;
      setHistory((previous) => {
        const existing = cursor ? previous.data : [];
        const ids = new Set(existing.map((visit) => visit.id));
        return { ...data, data: [...existing, ...data.data.filter((visit) => !ids.has(visit.id))] };
      });
    } catch (failure) {
      if (!request.signal.aborted && !onSessionError(failure)) {
        setError(extractApiErrorMessage(failure, "Could not load assistance history."));
      }
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }, [id, onSessionError]);

  useEffect(() => {
    void loadHistory();
    return () => pending.current?.abort();
  }, [loadHistory]);

  const visits = history?.data ?? [];
  const latest = visits[0]?.recorded_at;
  const visitSaved = (visit) => {
    setHistory((previous) => ({ ...previous, data: [visit, ...previous.data.filter(({ id }) => id !== visit.id)] }));
    setConfirmation("Assistance recorded.");
    onVisitSaved(visit.id);
  };

  return (
    <>
      <div className={styles.toolbar}>
        <div>
          <strong>Last assistance</strong>
          <span>{latest ? `${assistanceDate(latest)} · ${assistanceTime(latest)}`
            : history ? "No visits recorded" : error ? "History unavailable" : "Checking history…"}</span>
        </div>
        {history?.can_record && (
          <RecordAssistanceButton household={household} householdName={householdName}
            onOpen={() => setConfirmation("")} onSaved={visitSaved} onSessionError={onSessionError} />
        )}
      </div>
      <div role="status" className={confirmation ? styles.confirmation : undefined}>{confirmation}</div>
      {children}
      <section className={styles.history} aria-labelledby="assistance-history-heading">
        <h3 id="assistance-history-heading">Assistance history</h3>
        {visits.length > 0 && <VisitHistory visits={visits} />}
        {error ? (
          <Alert type="error" showIcon message={error}
            action={<Button onClick={() => loadHistory(history?.next_cursor)}>Retry</Button>} />
        ) : loading ? (
          <LocationLoader inline label="Loading assistance history" />
        ) : !visits.length ? <p>No assistance has been recorded for this household.</p> : null}
        {!loading && !error && history?.next_cursor && (
          <Button className={styles.record} onClick={() => loadHistory(history.next_cursor)}>Load older visits</Button>
        )}
      </section>
    </>
  );
}
