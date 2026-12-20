import { useState } from "react";
import dynamic from "next/dynamic";
import Button from "antd/lib/button";
import PlusOutlined from "@ant-design/icons/PlusOutlined";
import styles from "../styles/HouseholdAssistance.module.css";
import LocationLoader from "./LocationLoader";

const AssistanceVisitEditor = dynamic(() => import("./AssistanceVisitEditor"), {
  ssr: false,
  loading: () => (
    <div className="route-loading route-loading--indicator">
      <LocationLoader inline label="Opening assistance form" />
    </div>
  ),
});

export default function RecordAssistanceButton({
  household, householdName, voter, disabledReasonId, onOpen, onSaved, onSessionError,
}) {
  const [editor, setEditor] = useState(null);

  return (
    <>
      <Button icon={<PlusOutlined />} className={`${styles.record} ${styles.recordVisit}`}
        aria-haspopup="dialog" disabled={Boolean(disabledReasonId)} aria-describedby={disabledReasonId}
        onClick={() => { onOpen(); setEditor(true); }}>
        Record assistance
      </Button>
      {editor !== null && !disabledReasonId && (
        <AssistanceVisitEditor household={household} householdName={householdName} voter={voter}
          open={editor} onClose={() => setEditor(false)} onSessionError={onSessionError}
          onSaved={(visit) => { setEditor(false); onSaved(visit); }} />
      )}
    </>
  );
}
