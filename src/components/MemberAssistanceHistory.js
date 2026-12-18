import { useCallback, useEffect, useId, useRef, useState } from "react";
import Alert from "antd/lib/alert";
import Button from "antd/lib/button";
import { getMemberAssistanceHistory } from "../pages/api/assistance";
import { extractApiErrorMessage } from "../utils/api";
import { groupAssistanceByDate } from "../utils/assistanceDisplay";
import styles from "../styles/HouseholdAssistance.module.css";
import AssistanceItem from "./AssistanceItem";
import LocationLoader from "./LocationLoader";

export default function MemberAssistanceHistory({ recipientId, refreshKey, onSessionError }) {
  const headingId = useId();
  const pending = useRef(null);
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState(null);

  const loadHistory = useCallback(async (cursor) => {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setLoading(true);
    setFailure(null);
    try {
      const { data } = await getMemberAssistanceHistory(recipientId, cursor, request.signal);
      if (request.signal.aborted) return;
      setHistory((previous) => ({
        data: cursor ? [...previous.data, ...data.data] : data.data,
        nextCursor: data.next_cursor,
      }));
    } catch (error) {
      if (!request.signal.aborted && !onSessionError(error)) {
        setFailure({ cursor, message: extractApiErrorMessage(error, "Could not load this member’s assistance history.") });
      }
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }, [recipientId, onSessionError]);

  useEffect(() => {
    void loadHistory();
    return () => pending.current?.abort();
  }, [loadHistory, refreshKey]);

  const entries = history?.data ?? [];
  const dates = groupAssistanceByDate(entries);

  return (
    <section className={styles.history} aria-labelledby={headingId} aria-busy={loading}>
      <h4 id={headingId}>LGU assistance received</h4>
      {dates.size > 0 && (
        <div className={styles.dates}>
          {[...dates].map(([date, items]) => (
            <article key={date} className={styles.dateCard}>
              <h5>{date}</h5>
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
      ) : loading ? <LocationLoader inline label="Loading this member’s assistance" /> : entries.length === 0 ? (
        <p>No individual assistance has been recorded for this member.</p>
      ) : history?.nextCursor ? (
        <Button className={styles.record} onClick={() => loadHistory(history.nextCursor)}>Load older assistance</Button>
      ) : null}
    </section>
  );
}
