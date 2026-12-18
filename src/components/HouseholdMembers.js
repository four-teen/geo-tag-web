import { useEffect, useId, useRef, useState } from "react";
import Avatar from "antd/lib/avatar";
import Button from "antd/lib/button";
import DeceasedTag from "./DeceasedTag";
import MemberAssistanceHistory from "./MemberAssistanceHistory";
import { displayValue, fmtDate, fullName, storedImageUrl, toProperText, toUpperText, voterInitials } from "../utils/voterDisplay";
import styles from "../styles/Households.module.css";

const MEMBER_AVATAR_SIZES = { xs: 80, sm: 104, md: 104, lg: 120, xl: 120, xxl: 120 };
const SUMMARY_AVATAR_SIZES = { xs: 64, sm: 80, md: 88, lg: 88, xl: 88, xxl: 88 };

function MemberProfile({ member, detailsId, selected, onSelect, showSummary }) {
  const name = fullName(member);
  const detailsLabel = selected ? "Hide full details" : "Show full details";

  return (
    <li className={member.is_head ? `${styles.profile} ${styles.headProfile}` : styles.profile}>
      <div className={styles.profileSummary}>
        <Avatar
          className={styles.avatar}
          shape="square"
          size={showSummary ? SUMMARY_AVATAR_SIZES : MEMBER_AVATAR_SIZES}
          src={storedImageUrl(member.profile, "profile_picture") || undefined}
          alt=""
        >
          {voterInitials(member)}
        </Avatar>
        <div>
          <h3>{name}</h3>
          <p className={member.is_head ? styles.headLabel : styles.relationship}>{member.relationship_to_head}</p>
          <DeceasedTag isDeceased={member.is_deceased} />
        </div>
      </div>
      {showSummary && member.profile && <MemberFields member={member} summary />}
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

function MemberFields({ member, summary = false }) {
  const { profile } = member;
  const fields = [
    ["Voter ID", displayValue(toUpperText(member.voters_id_number), "Not assigned")],
    ["Precinct", displayValue(toUpperText(profile.precinct_no), "Unassigned")],
    ["Barangay", displayValue(profile.barangay_name, "Unassigned")],
    ["Purok / Sitio", displayValue(profile.purok_name, "Unassigned")],
  ];
  if (!summary) {
    fields.push(
      ["Date of birth", profile.birthdate ? fmtDate(profile.birthdate) : "Not recorded"],
      ["Sex", displayValue(toProperText(profile.sex))],
    );
  }

  return (
    <dl className={summary ? `${styles.fields} ${styles.profileFields}` : styles.fields}>
      {fields.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function HouseholdMembers({ members, showSummary = false, listClassName, onSessionError, assistanceRefreshKey }) {
  const [selectedId, setSelectedId] = useState(null);
  const detailsId = useId();
  const headingId = useId();
  const detailsRef = useRef(null);
  const detailsTrigger = useRef(null);
  const selected = members.find(({ recipient_id }) => recipient_id === selectedId);
  const listClasses = [styles.profileList, showSummary && styles.profileSummaryList, listClassName].filter(Boolean).join(" ");

  useEffect(() => {
    if (selectedId !== null) detailsRef.current?.focus();
  }, [selectedId]);

  const closeDetails = () => {
    setSelectedId(null);
    detailsTrigger.current?.focus();
  };

  return (
    <>
      <ul className={listClasses} aria-label="Household member profiles">
        {members.map((member) => (
          <MemberProfile
            key={member.recipient_id}
            member={member}
            detailsId={detailsId}
            selected={member === selected}
            showSummary={showSummary}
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
              <div className={styles.memberDetailsIdentity}>
                <h3 id={headingId}>{fullName(selected)}</h3>
                <DeceasedTag isDeceased={selected.is_deceased} />
              </div>
              <Button size="small" onClick={closeDetails}>Close details</Button>
            </div>
            <MemberFields member={selected} />
            <MemberAssistanceHistory key={selected.recipient_id} recipientId={selected.recipient_id}
              refreshKey={assistanceRefreshKey} onSessionError={onSessionError} />
          </>
        )}
      </section>
    </>
  );
}
