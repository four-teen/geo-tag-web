import { useEffect, useState } from "react";
import Link from "next/link";
import Alert from "antd/lib/alert";
import Button from "antd/lib/button";
import DatePicker from "antd/lib/date-picker";
import Input from "antd/lib/input";
import Modal from "antd/lib/modal";
import Segmented from "antd/lib/segmented";
import Table from "antd/lib/table";
import dayjs from "dayjs";
import { getHouseholdTagging } from "../pages/api/activity-logs";
import { getRoleLabel } from "../utils/access";
import { extractApiErrorMessage } from "../utils/api";
import LocationLoader from "./LocationLoader";
import styles from "../styles/HouseholdTagging.module.css";

const emptyFilters = { date_from: "", date_to: "", search: "" };
const views = [{ label: "By household", value: "households" }, { label: "By staff member", value: "staff" }];
const actionLabels = {
  household_created: "Household created",
  location_tagged: "Location tagged",
  pin_corrected: "Pin corrected",
};
const manila = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });
const number = new Intl.NumberFormat("en-PH");

function Timestamp({ value }) {
  return value ? <time dateTime={value}>{manila.format(new Date(value))}</time> : null;
}

function Attribution({ event, empty, date }) {
  return (
    <div className={styles.cell}>
      <span className={event ? styles.actor : styles.muted}>{event?.name || empty}</span>
      <Timestamp value={event?.occurred_at || date} />
    </div>
  );
}

function HouseholdName({ row, link }) {
  const name = row.head_name || `Household #${row.household_id}`;
  return (
    <div className={styles.cell}>
      {link ? <Link href={{ pathname: "/households", query: { household: row.household_id } }}>{name}</Link>
        : <strong>{name}</strong>}
      <span>{[`#${row.household_id}`, row.barangay_name, row.purok_name].filter(Boolean).join(" · ")}</span>
    </div>
  );
}

const householdColumns = [
  { title: "Household", key: "household", width: 220, render: (_, row) => <HouseholdName row={row} link /> },
  { title: "Created by", key: "created", width: 155, render: (_, row) => (
    <Attribution event={row.created} empty="Staff not recorded" date={row.created_at} />
  ) },
  { title: "First location tagged by", key: "tagged", width: 195, render: (_, row) => (
    <div className={styles.cell}>
      <Attribution event={row.tagged} empty={row.has_location ? "Staff not recorded" : "Location not set"} />
      {row.earlier_location_save && (
        <span className={styles.earlierSave}>
          Earlier save by {row.earlier_location_save.name}<br />
          <Timestamp value={row.earlier_location_save.occurred_at} />
        </span>
      )}
    </div>
  ) },
  { title: "Last pin correction", key: "corrected", width: 155, render: (_, row) => (
    <Attribution event={row.corrected} empty="No correction recorded" />
  ) },
];

const historyColumns = [
  { title: "Date and time", dataIndex: "occurred_at", width: 175, render: (value) => <Timestamp value={value} /> },
  { title: "Action", dataIndex: "action", width: 150, render: (action) => actionLabels[action] || action },
  { title: "Household", key: "household", render: (_, row) => <HouseholdName row={row} link={row.current_household} /> },
];

function TaggingTable({ section, filters, columns, rowKey, label, empty, width, onSessionError }) {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const request = new AbortController();
    setResult(null);
    setError("");
    getHouseholdTagging(section, { ...filters, page }, request.signal).then(({ data }) => {
      if (!request.signal.aborted) setResult(data);
    }).catch((failure) => {
      if (!request.signal.aborted && !onSessionError(failure)) {
        setError(extractApiErrorMessage(failure, "Could not load the household tagging report."));
      }
    });
    return () => request.abort();
  }, [section, filters, page, attempt, onSessionError]);

  if (error) {
    return <Alert type="error" showIcon message={error}
      action={<Button onClick={() => setAttempt((current) => current + 1)}>Retry</Button>} />;
  }
  if (!result) return <LocationLoader inline label={label} />;

  const { total, current_page: current, per_page: pageSize } = result.pagination;
  return (
    <Table rowKey={rowKey} columns={columns} dataSource={result.data} scroll={{ x: width }}
      locale={{ emptyText: empty }}
      pagination={{ current, pageSize, total, hideOnSinglePage: true, showSizeChanger: false, onChange: setPage }} />
  );
}

export default function HouseholdTaggingReport({ onSessionError }) {
  const [view, setView] = useState("households");
  const [filters, setFilters] = useState(emptyFilters);
  const [applied, setApplied] = useState(emptyFilters);
  const [staff, setStaff] = useState(null);
  const invalidDates = filters.date_from && filters.date_to && filters.date_to < filters.date_from;
  const tableKey = JSON.stringify([view, applied]);
  const staffColumns = [
    { title: "Staff member", key: "staff", width: 245, render: (_, row) => (
      <div className={styles.cell}>
        <Button type="link" className={styles.staffLink} onClick={() => setStaff(row)}
          aria-label={`View household work history for ${row.name}`}>{row.name}</Button>
        <span>{getRoleLabel(row.role)}{row.account_status === "Active" ? "" : ` · ${row.account_status}`}</span>
      </div>
    ) },
    ...[
      ["Households created", "households_created"],
      ["Locations tagged", "locations_tagged"],
      ["Pin corrections", "pin_corrections"],
    ].map(([title, dataIndex]) => ({
      title, dataIndex, width: 140, align: "right", render: (value) => <strong>{number.format(value)}</strong>,
    })),
  ];

  return (
    <section className={`dashboard-card activity-log-table-card ${styles.report}`} aria-label="Household tagging report">
      <Segmented options={views} value={view} onChange={(next) => {
        setView(next);
        setFilters((current) => ({ ...current, search: "" }));
        setApplied((current) => ({ ...current, search: "" }));
      }} />
      <form onSubmit={(event) => {
        event.preventDefault();
        if (!invalidDates) setApplied({ ...filters, search: filters.search.trim() });
      }}>
        <div className="activity-log-filter-grid">
          {[["date_from", "Date from"], ["date_to", "Date to"]].map(([key, label]) => (
            <label key={key}>
              <span>{label}</span>
              <DatePicker aria-label={label} value={filters[key] ? dayjs(filters[key]) : null} format="YYYY-MM-DD"
                onChange={(_, value) => setFilters((current) => ({ ...current, [key]: value }))} />
            </label>
          ))}
          <label>
            <span>{view === "households" ? "Find a household" : "Find a staff member"}</span>
            <Input allowClear maxLength={120} value={filters.search}
              placeholder={view === "households" ? "Head name, area or household number" : "Name or username"}
              onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} />
          </label>
        </div>
        {invalidDates && <p role="alert" className={styles.validation}>Choose an end date on or after the start date.</p>}
        <div className="activity-log-filter-actions">
          <Button onClick={() => { setFilters(emptyFilters); setApplied(emptyFilters); }}>Clear filters</Button>
          <Button type="primary" htmlType="submit" disabled={Boolean(invalidDates)}>Apply filters</Button>
        </div>
      </form>
      <p className={styles.note}>
        {view === "households"
          ? "Dates and times are shown in Philippine time. Earlier audit entries can verify a save when first-tag credit is unavailable."
          : "Locations tagged counts the first saved pin. Corrections count changes to a saved pin. Work history uses Philippine time."}
      </p>
      {view === "households" ? (
        <TaggingTable key={tableKey} section="households" filters={applied} columns={householdColumns} width={725}
          rowKey="household_id" label="Loading household tagging" empty="No households match these filters."
          onSessionError={onSessionError} />
      ) : (
        <TaggingTable key={tableKey} section="staff" filters={applied} columns={staffColumns} width={665}
          rowKey="user_id" label="Loading staff totals" empty="No staff accounts match these filters."
          onSessionError={onSessionError} />
      )}
      {staff && <Modal open centered width={760} footer={null} title={`Household work history · ${staff.name}`}
        onCancel={() => setStaff(null)}>
        <TaggingTable section={`staff/${staff.user_id}/history`} filters={applied} columns={historyColumns} width={510}
          rowKey="id" label="Loading staff work history" empty="No household work was recorded in this date range."
          onSessionError={onSessionError} />
      </Modal>}
    </section>
  );
}
