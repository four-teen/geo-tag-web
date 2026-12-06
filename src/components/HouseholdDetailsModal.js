import { useEffect, useId, useRef, useState } from "react";
import Alert from "antd/lib/alert";
import Avatar from "antd/lib/avatar";
import Button from "antd/lib/button";
import Empty from "antd/lib/empty";
import Modal from "antd/lib/modal";
import { getHouseholdDetails } from "../pages/api/recipients";
import { extractApiErrorMessage } from "../utils/api";
import { displayValue, fmtDate, fullName, storedImageUrl, toProperText, toUpperText, voterInitials } from "../utils/voterDisplay";
import styles from "../styles/Households.module.css";
import HouseholdResidence from "./HouseholdResidence";
import LocationLoader from "./LocationLoader";

const MEMBER_AVATAR_SIZES = { xs: 80, sm: 104, md: 104, lg: 120, xl: 120, xxl: 120 };

function MemberProfile({ member, detailsId, selected, onSelect }) {
  const name = fullName(member);
  const detailsLabel = selected ? "Hide full details" : "Show full details";

  return (
    <li className={member.is_head ? `${styles.profile} ${styles.headProfile}` : styles.profile}>
      <div className={styles.profileSummary}>
        <Avatar
          className={styles.avatar}
          shape="square"
          size={MEMBER_AVATAR_SIZES}
          src={storedImageUrl(member.profile, "profile_picture") || undefined}
          alt=""
        >
          {voterInitials(member)}
        </Avatar>
        <div>
          <h3>{name}</h3>
          <p className={member.is_head ? styles.headLabel : styles.relationship}>{member.relationship_to_head}</p>
        </div>
      </div>
      <div className={styles.profileAction}>
        {member.profile ? (
          <Button
            block
            size="small"
            aria-label={detailsLabel + " for " + name}
            aria-expanded={selected}
            aria-controls={detailsId}
            onClick={onSelect}
          >
            {detailsLabel}
          </Button>
        ) : (
          <p className={styles.accessNote}>Profile outside your barangay access.</p>
        )}
      </div>
    </li>
  );
}

function MemberFields({ member }) {
  const { profile } = member;
  const fields = [
    ["Voter ID", displayValue(toUpperText(member.voters_id_number), "Not assigned")],
    ["Precinct", displayValue(toUpperText(profile.precinct_no), "Unassigned")],
    ["Barangay", displayValue(profile.barangay_name, "Unassigned")],
    ["Purok / Sitio", displayValue(profile.purok_name, "Unassigned")],
    ["Date of birth", profile.birthdate ? fmtDate(profile.birthdate) : "Not recorded"],
    ["Sex", displayValue(toProperText(profile.sex))],
  ];

  return (
    <dl className={styles.fields}>
      {fields.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function HouseholdMembers({ members }) {
  const [selectedId, setSelectedId] = useState(null);
  const detailsId = useId();
  const headingId = useId();
  const detailsRef = useRef(null);
  const detailsTrigger = useRef(null);
  const selected = members.find(({ recipient_id }) => recipient_id === selectedId);

  useEffect(() => {
    if (selectedId !== null) detailsRef.current?.focus();
  }, [selectedId]);

  const closeDetails = () => {
    setSelectedId(null);
    detailsTrigger.current?.focus();
  };

  return (
    <>
      <ul className={styles.profileList} aria-label="Household member profiles">
        {members.map((member) => (
          <MemberProfile
            key={member.recipient_id}
            member={member}
            detailsId={detailsId}
            selected={member === selected}
            onSelect={(event) => {
              if (member === selected) {
                closeDetails();
              } else {
                detailsTrigger.current = event.currentTarget;
                setSelectedId(member.recipient_id);
              }
            }}
          />
        ))}
      </ul>
      <section ref={detailsRef} id={detailsId} className={styles.memberDetails} tabIndex={-1}
        aria-labelledby={selected ? headingId : undefined} hidden={!selected}>
        {selected && (
          <>
            <div className={styles.memberDetailsHeader}>
              <h3 id={headingId}>{fullName(selected)}</h3>
              <Button size="small" onClick={closeDetails}>Close details</Button>
            </div>
            <MemberFields member={selected} />
          </>
        )}
      </section>
    </>
  );
}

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
          {members.length ? <HouseholdMembers key={householdId} members={members} /> : <Empty description="No household members found" />}
        </>
      )}
    </Modal>
  );
}
