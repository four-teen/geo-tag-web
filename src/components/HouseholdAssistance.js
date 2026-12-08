import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Alert from "antd/lib/alert";
import Button from "antd/lib/button";
import PlusOutlined from "@ant-design/icons/PlusOutlined";
import { getAssistanceVisits } from "../pages/api/assistance";
import { extractApiErrorMessage } from "../utils/api";
import { fullName } from "../utils/voterDisplay";
import styles from "../styles/HouseholdAssistance.module.css";
import AssistanceItem from "./AssistanceItem";
import LocationLoader from "./LocationLoader";

const AssistanceVisitEditor = dynamic(() => import("./AssistanceVisitEditor"), {
  ssr: false,
  loading: () => (
    <div className="route-loading route-loading--indicator">
      <LocationLoader inline label="Opening assistance form" />
    </div>
  ),
});

const manilaDate = new Intl.DateTimeFormat("en-PH", { dateStyle: "long", timeZone: "Asia/Manila" });
const manilaTime = new Intl.DateTimeFormat("en-PH", { timeStyle: "short", timeZone: "Asia/Manila" });

function VisitHistory({ visits }) {
  const dates = new Map();
  for (const visit of visits) {
    const date = manilaDate.format(new Date(visit.recorded_at));
    if (!dates.has(date)) dates.set(date, []);
    dates.get(date).push(visit);
  }

  return (
    <div className={styles.dates}>
      {[...dates].map(([date, day]) => (
        <article key={date} className={styles.dateCard}>
          <h4>{date}</h4>
          {day.map((visit) => (
            <div className={styles.visit} key={visit.id}>
              <div className={styles.visitHeader}>
                <time dateTime={visit.recorded_at}>{manilaTime.format(new Date(visit.recorded_at))}</time>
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

export default function HouseholdAssistance({ household, onSessionError, children }) {
  const id = household.household_id;
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editor, setEditor] = useState(null);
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
  const latest = visits.length ? new Date(visits[0].recorded_at) : null;
  const visitSaved = (visit) => {
    setHistory((previous) => ({ ...previous, data: [visit, ...previous.data.filter(({ id }) => id !== visit.id)] }));
    setEditor(false);
    setConfirmation("Assistance recorded.");
  };

  return (
    <>
      <div className={styles.toolbar}>
        <div>
          <strong>Last assistance</strong>
          <span>{latest ? `${manilaDate.format(latest)} · ${manilaTime.format(latest)}`
            : history ? "No visits recorded" : error ? "History unavailable" : "Checking history…"}</span>
        </div>
        {history?.can_record && (
          <Button icon={<PlusOutlined />} className={`${styles.record} ${styles.recordVisit}`}
            onClick={() => { setConfirmation(""); setEditor(true); }}>Record assistance</Button>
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
      {editor !== null && (
        <AssistanceVisitEditor household={household} householdName={householdName} open={editor}
          onClose={() => setEditor(false)} onSaved={visitSaved} onSessionError={onSessionError} />
      )}
    </>
  );
}
