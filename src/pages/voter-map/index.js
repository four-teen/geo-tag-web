import Head from "next/head";
import dynamic from "next/dynamic";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import { Alert, Skeleton } from "antd";
import Cookies from "js-cookie";
import Layout from "../layouts";
import { Auth } from "../api/auth";
import { getVoterMap } from "../api/recipients";
import { extractApiErrorMessage } from "../../utils/api";
import styles from "../../styles/VoterMap.module.css";

const MapPanel = dynamic(() => import("../../components/SultanKudaratVoterMap"), {
  ssr: false,
  loading: () => <div className={styles.loading}><Skeleton active /></div>,
});

export default function VoterMapPage() {
  const router = useRouter();
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!router.isReady) return;
    const request = new AbortController();

    async function loadMap() {
      const destination = await Auth(router.pathname);
      if (request.signal.aborted) return;
      if (destination !== router.pathname) {
        void router.replace({ pathname: destination });
        return;
      }

      try {
        const { data } = await getVoterMap(request.signal);
        if (!request.signal.aborted) setResult({ voters: data.data, total: data.counts.total });
      } catch (error) {
        if (request.signal.aborted) return;

        if (error?.response?.status === 401) {
          Cookies.remove("accessToken");
          void router.replace({ pathname: "/" });
          return;
        }

        setResult({ error: extractApiErrorMessage(error, "Unable to load voter locations.") });
      }
    }

    void loadMap();
    return () => request.abort();
  }, [router]);

  return (
    <Layout>
      <Head><title>Voter Map</title></Head>
      <main className="voter-registry-page">
        <h1 className={styles.title}>Sultan Kudarat voter map</h1>
        {!result ? (
          <div className={styles.loading}><Skeleton active /></div>
        ) : result.error ? (
          <Alert type="error" message={result.error} showIcon />
        ) : (
          <MapPanel voters={result.voters} total={result.total} />
        )}
      </main>
    </Layout>
  );
}
