import Head from "next/head";
import { useRouter } from "next/router";
import { useCallback, useEffect, useRef, useState } from "react";
import Alert from "antd/lib/alert";
import Button from "antd/lib/button";
import Empty from "antd/lib/empty";
import QrcodeOutlined from "@ant-design/icons/QrcodeOutlined";
import Cookies from "js-cookie";
import Layout from "../layouts";
import { Auth } from "../api/auth";
import { getHouseholdDetails } from "../api/recipients";
import HouseholdMembers from "../../components/HouseholdMembers";
import HouseholdQrScanner from "../../components/HouseholdQrScanner";
import LocationLoader from "../../components/LocationLoader";
import { extractApiErrorMessage } from "../../utils/api";
import { fullName } from "../../utils/voterDisplay";
import styles from "../../styles/HouseholdQrReader.module.css";

const READER_PATH = "/qr-reader";

export default function QrReaderPage() {
  const { isReady, replace } = useRouter();
  const [ready, setReady] = useState(false);
  const [householdId, setHouseholdId] = useState(null);
  const [result, setResult] = useState(null);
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
    if (!ready || householdId === null) return;
    const request = new AbortController();
    getHouseholdDetails(householdId, request.signal)
      .then(({ data }) => {
        if (!request.signal.aborted) setResult({ household: data.data });
      })
      .catch((error) => {
        if (!request.signal.aborted && !onSessionError(error)) {
          setResult({ error: extractApiErrorMessage(error, "Unable to load household members.") });
        }
      });
    return () => request.abort();
  }, [householdId, onSessionError, ready]);

  useEffect(() => {
    if (result) resultHeading.current?.focus();
  }, [result]);

  const reset = () => {
    setResult(null);
    setHouseholdId(null);
  };

  const members = result?.household?.members ?? [];
  const head = members.find((member) => member.is_head);

  return (
    <Layout>
      <Head><title>QR Reader</title></Head>
      <main className={`voter-registry-page ${styles.reader}`}>
        <h1 className={styles.title}>QR Reader</h1>
        {!ready ? <LocationLoader compact label="Opening QR Reader" /> : householdId === null ? (
          <HouseholdQrScanner onScan={setHouseholdId} />
        ) : (
          <section className={styles.result} aria-labelledby="scanned-household-heading" aria-busy={!result}>
            <header className={styles.resultHeader}>
              <div>
                <h2 ref={resultHeading} tabIndex={-1} id="scanned-household-heading">Household members</h2>
                {result?.household && (
                  <div className={styles.summary}>
                    {head && <strong>{fullName(head)}</strong>}
                    <span>{members.length} {members.length === 1 ? "member" : "members"}</span>
                  </div>
                )}
              </div>
              <Button icon={<QrcodeOutlined />} onClick={reset}>Scan another</Button>
            </header>
            {!result ? <LocationLoader compact label="Loading household members" /> : result.error ? (
              <Alert type="error" message={result.error} showIcon />
            ) : members.length ? (
              <HouseholdMembers key={householdId} members={members} />
            ) : (
              <Empty description="No household members are available." />
            )}
          </section>
        )}
      </main>
    </Layout>
  );
}
