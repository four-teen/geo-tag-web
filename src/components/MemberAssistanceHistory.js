import { useCallback, useEffect, useId, useRef, useState } from "react";
import DownOutlined from "@ant-design/icons/DownOutlined";
import HeartOutlined from "@ant-design/icons/HeartOutlined";
import Alert from "antd/lib/alert";
import Button from "antd/lib/button";
import { getMemberAssistanceHistory } from "../pages/api/assistance";
import { extractApiErrorMessage } from "../utils/api";
import { groupAssistanceByDate } from "../utils/assistanceDisplay";
import styles from "../styles/HouseholdAssistance.module.css";
import AssistanceItem from "./AssistanceItem";
import LocationLoader from "./LocationLoader";
import RecordAssistanceButton from "./RecordAssistanceButton";

export default function MemberAssistanceHistory({
  recipientId, refreshKey, onSessionError, masterlist = false, household, canRecord = false,
}) {
  const headingId = useId();
  const panelId = useId();
  const pending = useRef(null);
  const dateList = useRef(null);
  const [expanded, setExpanded] = useState(!masterlist);
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(!masterlist);
  const [failure, setFailure] = useState(null);
  const [confirmation, setConfirmation] = useState("");

  const loadHistory = useCallback(async (cursor) => {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setLoading(true);
    setFailure(null);
    let nextCursor = cursor;
    try {
      do {
        const append = Boolean(nextCursor);
        const { data } = await getMemberAssistanceHistory(recipientId, nextCursor, request.signal);
        if (request.signal.aborted) return;
        setHistory((previous) => ({
          data: append ? [...previous.data, ...data.data] : data.data,
          nextCursor: data.next_cursor,
        }));
        nextCursor = data.next_cursor;
      } while (masterlist && nextCursor);
    } catch (error) {
      if (!request.signal.aborted && !onSessionError(error)) {
        setFailure({ cursor: nextCursor, message: extractApiErrorMessage(error, "Could not load assistance history.") });
      }
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }, [recipientId, onSessionError, masterlist]);

  useEffect(() => {
    if (!masterlist) void loadHistory();
    return () => pending.current?.abort();
  }, [loadHistory, refreshKey, masterlist]);

  // A null cursor means the last page arrived. A new save can appear before the first page loads.
  const historyComplete = history?.nextCursor === null;
  const toggleHistory = () => {
    if (expanded) {
      pending.current?.abort();
      setLoading(false);
    } else if (!historyComplete) {
      void loadHistory(history?.nextCursor);
    }
    setExpanded(!expanded);
  };

  const entries = history?.data ?? [];
  const dates = groupAssistanceByDate(expanded ? entries : []);
  const DateHeading = masterlist ? "h4" : "h5";
  const voter = household?.members?.find((member) => Number(member.recipient_id) === Number(recipientId));
  const unavailable = !household
    ? "Assign this voter to a household before recording assistance."
    : !household.can_view_location || !voter
      ? "You cannot record assistance for this household."
      : "";

  const visitSaved = (visit) => {
    setExpanded(true);
    setConfirmation("Assistance recorded.");
    if (dateList.current) dateList.current.scrollTop = 0;
    // The visit response lists items in insertion order. Voter history shows newest IDs first.
    const saved = visit.items.map((item) => ({ ...item, recorded_at: visit.recorded_at })).reverse();
    const ids = new Set(saved.map((item) => item.id));
    setHistory((previous) => ({
      ...previous,
      data: [...saved, ...(previous?.data || []).filter((item) => !ids.has(item.id))],
    }));
    if (!historyComplete || loading || failure) void loadHistory();
  };

  const content = expanded && (
    <>
      {dates.size > 0 && (
        <div ref={dateList} className={masterlist ? `${styles.dates} ${styles.masterlistDates}` : styles.dates}>
          {[...dates].map(([date, items]) => (
            <article key={date} className={styles.dateCard}>
              <DateHeading>{date}</DateHeading>
              <ul className={`${styles.itemList} ${styles.memberItems}`}>
                {items.map((item) => (
                  <AssistanceItem key={item.id} name={item.assistance_name}
                    recordedAt={item.recorded_at} quantity={item.quantity} amount={item.amount} />
                ))}
              </ul>
            </article>
          ))}
        </div>
      )}
      {failure ? (
        <Alert type="error" showIcon message={failure.message}
          action={<Button onClick={() => loadHistory(failure.cursor)}>Retry</Button>} />
      ) : loading ? <LocationLoader inline label={entries.length ? "Loading older assistance" : "Loading assistance history"} /> : entries.length === 0 ? (
        <p className={styles.empty}>
          {masterlist ? "No assistance received." : "No individual assistance has been recorded for this member."}
        </p>
      ) : history?.nextCursor ? (
        <Button className={styles.record} onClick={() => loadHistory(history.nextCursor)}>Load older assistance</Button>
      ) : null}
    </>
  );

  if (!masterlist) {
    return (
      <section className={styles.history} aria-labelledby={headingId} aria-busy={loading}>
        <h4 id={headingId}>LGU assistance received</h4>
        {content}
      </section>
    );
  }

  return (
    <section className="voter-household" aria-labelledby={headingId}>
      <div className={`voter-household-heading ${styles.masterlistHeading}`} data-expanded={expanded}>
        <h3 id={headingId}>
          <button type="button" className={styles.historyToggle} aria-expanded={expanded}
            aria-controls={panelId} onClick={toggleHistory}>
            <span className="voter-household-title">
              <HeartOutlined aria-hidden="true" /> LGU assistance received
            </span>
            <DownOutlined aria-hidden="true" className={styles.chevron} />
          </button>
        </h3>
        {canRecord && (
          <RecordAssistanceButton key={household?.household_id} household={household} voter={voter}
            disabledReasonId={unavailable ? headingId + "-reason" : undefined}
            onOpen={() => setConfirmation("")} onSaved={visitSaved} onSessionError={onSessionError} />
        )}
      </div>
      <div id={panelId} hidden={!expanded} aria-busy={loading}>
        {canRecord && unavailable && (
          <p className={styles.recordHint} id={headingId + "-reason"}>{unavailable}</p>
        )}
        {confirmation && <div role="status" className={styles.confirmation}>{confirmation}</div>}
        {content}
      </div>
    </section>
  );
}
