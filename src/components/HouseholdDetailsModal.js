import { useEffect, useState } from "react";
import Alert from "antd/lib/alert";
import Empty from "antd/lib/empty";
import Modal from "antd/lib/modal";
import { getHouseholdDetails } from "../pages/api/recipients";
import { extractApiErrorMessage } from "../utils/api";
import { fullName } from "../utils/voterDisplay";
import styles from "../styles/Households.module.css";
import HouseholdMembers from "./HouseholdMembers";
import HouseholdResidence from "./HouseholdResidence";
import LocationLoader from "./LocationLoader";

export default function HouseholdDetailsModal({
  householdId, open, onClose, afterClose, onSessionError, onResidenceSaved,
}) {
  const [details, setDetails] = useState(null);

  useEffect(() => {
    if (!open || !householdId) return;
    setDetails(null);
    const request = new AbortController();
    getHouseholdDetails(householdId, request.signal)
      .then(({ data }) => {
        if (!request.signal.aborted) setDetails({ id: householdId, household: data.data });
      })
      .catch((error) => {
        if (request.signal.aborted || onSessionError(error)) return;
        setDetails({ id: householdId, error: extractApiErrorMessage(error, "Unable to load household members.") });
      });
    return () => request.abort();
  }, [open, householdId, onSessionError]);

  const selected = details?.id === householdId ? details : null;
  const household = selected?.household;
  const members = household?.members || [];
  const head = members.find((member) => member.is_head);

  return (
    <Modal
      open={open}
      className={styles.membersModal}
      title={
        <>
          <div className={styles.modalTitle}>Household members</div>
          {members.length > 0 && (
            <div className={styles.modalMeta}>
              {head && <strong>{fullName(head)}</strong>}
              <span>{members.length} {members.length === 1 ? "member" : "members"}</span>
            </div>
          )}
        </>
      }
      width={1100}
      centered
      destroyOnClose
      footer={null}
      onCancel={onClose}
      afterClose={afterClose}
    >
      {!selected ? (
        <LocationLoader compact label="Loading household members" />
      ) : selected.error ? (
        <Alert type="error" message={selected.error} showIcon />
      ) : (
        <>
          <HouseholdResidence
            key={householdId}
            household={household}
            redirectForSession={onSessionError}
            onSaved={(location) => {
              setDetails((current) => current?.id === householdId
                ? { ...current, household: { ...current.household, location } }
                : current);
              onResidenceSaved?.(householdId, location);
            }}
          />
          {members.length ? <HouseholdMembers key={householdId} members={members} onSessionError={onSessionError} />
            : <Empty description="No household members found" />}
        </>
      )}
    </Modal>
  );
}
