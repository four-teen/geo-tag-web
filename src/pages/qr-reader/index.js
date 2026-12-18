import Head from "next/head";
import dynamic from "next/dynamic";
import { useRouter } from "next/router";
import { useCallback, useEffect, useRef, useState } from "react";
import Alert from "antd/lib/alert";
import Button from "antd/lib/button";
import Empty from "antd/lib/empty";
import QuestionCircleOutlined from "@ant-design/icons/QuestionCircleOutlined";
import Cookies from "js-cookie";
import Layout from "../layouts";
import { Auth } from "../api/auth";
import { getHouseholdDetails } from "../api/recipients";
import HouseholdAssistance from "../../components/HouseholdAssistance";
import HouseholdMembers from "../../components/HouseholdMembers";
import HouseholdQrScanner from "../../components/HouseholdQrScanner";
import LocationLoader from "../../components/LocationLoader";
import { extractApiErrorMessage } from "../../utils/api";
import { fullName } from "../../utils/voterDisplay";
import styles from "../../styles/HouseholdQrReader.module.css";

const READER_PATH = "/qr-reader";
const QrReaderHelp = dynamic(() => import("../../components/QrReaderHelp"), {
  ssr: false,
  loading: () => (
    <div className="route-loading route-loading--indicator">
      <LocationLoader inline label="Opening QR Reader help" />
    </div>
  ),
});

export default function QrReaderPage() {
  const { isReady, replace } = useRouter();
  const [ready, setReady] = useState(false);
  const [scan, setScan] = useState(null);
  const [result, setResult] = useState(null);
  const [helpOpen, setHelpOpen] = useState(null);
  const [latestRecordedVisitId, setLatestRecordedVisitId] = useState(null);
  const resultHeading = useRef(null);

  useEffect(() => {
    if (!isReady) return;
    let active = true;
    Auth(READER_PATH).then((destination) => {
      if (!active) return;
      if (destination === READER_PATH) setReady(true);
      else void replace(destination);
    });
    return () => { active = false; };
  }, [isReady, replace]);

  const onSessionError = useCallback((error) => {
    if (error?.response?.status === 401) {
      Cookies.remove("accessToken");
      void replace("/");
      return true;
    }
    if (error?.response?.data?.data?.must_change_password) {
      Cookies.set("must_change_password", "1");
      void replace("/change-password");
      return true;
    }
    return false;
  }, [replace]);

  useEffect(() => {
    if (!ready || !scan) return;
    const request = new AbortController();
    getHouseholdDetails(scan.householdId, request.signal)
      .then(({ data }) => {
        if (!request.signal.aborted) setResult({ scan, household: data.data });
      })
      .catch((error) => {
        if (!request.signal.aborted && !onSessionError(error)) {
          setResult({ scan, error: extractApiErrorMessage(error, "Unable to load household members.") });
        }
      });
    return () => request.abort();
  }, [scan, onSessionError, ready]);

  const outcome = result?.scan === scan ? result : null;
  useEffect(() => {
    if (outcome) resultHeading.current?.focus({ preventScroll: true });
  }, [outcome]);

  const members = outcome?.household?.members ?? [];
  const head = members.find((member) => member.is_head);

  return (
    <Layout>
      <Head><title>QR Reader</title></Head>
      <main className={`voter-registry-page ${styles.reader}`}>
        <header className={styles.pageHeader}>
          <h1 className={styles.title}>QR Reader</h1>
          <Button className={styles.helpButton} icon={<QuestionCircleOutlined aria-hidden="true" />}
            aria-label="QR Reader help" aria-haspopup="dialog" title="QR Reader help" onClick={() => setHelpOpen(true)} />
        </header>
        {helpOpen !== null && <QrReaderHelp open={helpOpen} onClose={() => setHelpOpen(false)} />}
        {!ready ? <LocationLoader compact label="Opening QR Reader" /> : (
          <HouseholdQrScanner
            scanned={Boolean(scan)}
            onScanStart={() => { setScan(null); setResult(null); }}
            onScan={(householdId) => setScan({ householdId })}
          />
        )}
        {scan && (
          <section className={styles.result} aria-labelledby="scanned-household-heading" aria-busy={!outcome}>
            <header className={styles.resultHeader}>
              <h2 ref={resultHeading} tabIndex={-1} id="scanned-household-heading">Household members</h2>
              {outcome?.household && (
                <div className={styles.summary}>
                  {head && <strong>{fullName(head)}</strong>}
                  <span>{members.length} {members.length === 1 ? "member" : "members"}</span>
                </div>
              )}
            </header>
            {!outcome ? <LocationLoader compact label="Loading household members" /> : outcome.error ? (
              <Alert type="error" message={outcome.error} showIcon />
            ) : (
              <HouseholdAssistance key={scan.householdId} household={outcome.household} onSessionError={onSessionError}
                onVisitSaved={setLatestRecordedVisitId}>
                {members.length
                  ? <HouseholdMembers members={members} showSummary listClassName={styles.entrance}
                    onSessionError={onSessionError} assistanceRefreshKey={latestRecordedVisitId} />
                  : <Empty description="No household members are available." />}
              </HouseholdAssistance>
            )}
          </section>
        )}
      </main>
    </Layout>
  );
}
