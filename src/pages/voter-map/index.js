import Head from "next/head";
import { readFile } from "fs/promises";
import path from "path";
import boundaries from "../../data/sultan-kudarat-boundaries.json";
import Router, { useRouter } from "next/router";
import { useEffect, useState } from "react";
import Cookies from "js-cookie";
import LocationLoader from "../../components/LocationLoader";
import Layout from "../layouts";
import { Auth } from "../api/auth";
import { getVoterMap } from "../api/recipients";
import { extractApiErrorMessage } from "../../utils/api";
import styles from "../../styles/VoterMap.module.css";

// Send only the names to the browser. The polygon files still load on demand.
export async function getStaticProps() {
  const directory = path.join(process.cwd(), "public/data/sultan-kudarat/barangays");
  const barangayNames = await Promise.all(boundaries.localities.features.map(async ({ properties }) => {
    const file = await readFile(path.join(directory, properties.psgc + ".json"), "utf8");
    return [properties.psgc, JSON.parse(file).features.map(({ properties }) => properties.name)];
  }));
  return { props: { barangaysByLocality: Object.fromEntries(barangayNames) } };
}

export default function VoterMapPage({ barangaysByLocality }) {
  const { isReady, pathname } = useRouter();
  const [result, setResult] = useState(null);
  const [progress, setProgress] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!isReady) return;
    const request = new AbortController();

    async function loadMap() {
      const destination = await Auth(pathname);
      if (request.signal.aborted) return;
      if (destination !== pathname) {
        void Router.replace(destination);
        return;
      }

      try {
        const [{ default: Panel }, { data }] = await Promise.all([
          import(/* webpackChunkName: "voter-map-panel" */ "../../components/SultanKudaratVoterMap"),
          getVoterMap({
            signal: request.signal,
            onProgress: (update) => {
              if (request.signal.aborted) return;
              setProgress(update.percent === 100 ? { status: "Preparing the map…" } : update);
            },
          }),
        ]);
        if (!request.signal.aborted) setResult({ Panel, locations: data.data, counts: data.counts });
      } catch (error) {
        if (request.signal.aborted) return;

        if (error?.response?.status === 401) {
          Cookies.remove("accessToken");
          void Router.replace("/");
          return;
        }

        const message = error?.code === "ECONNABORTED"
          ? "The voter map took too long to respond."
          : extractApiErrorMessage(error, "Unable to load voter locations.");
        setResult({ error: message });
        request.abort();
      }
    }

    void loadMap();
    return () => request.abort();
  }, [isReady, pathname, attempt]);

  const retry = () => {
    setProgress(null);
    setResult(null);
    setAttempt((count) => count + 1);
  };
  const MapPanel = result?.Panel;

  return (
    <Layout>
      <Head><title>Voter Map</title></Head>
      <main className="voter-registry-page">
        <h1 className={styles.title}>Sultan Kudarat voter residence map</h1>
        {!result ? (
          <LocationLoader progress={progress} label="Loading voter map" />
        ) : result.error ? (
          <div className="dashboard-card dashboard-empty">
            <p role="alert">{result.error}</p>
            <button className="dashboard-retry" type="button" onClick={retry}>Try again</button>
          </div>
        ) : (
          <MapPanel locations={result.locations} counts={result.counts} barangaysByLocality={barangaysByLocality} />
        )}
      </main>
    </Layout>
  );
}
