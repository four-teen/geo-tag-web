import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "@/styles/globals.css";
import "react-toastify/dist/ReactToastify.css";

import { ToastContainer } from "react-toastify";
import type { AppProps } from "next/app";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import { installStaffPageContext, logStaffPageView } from "../utils/activity";
import LocationLoader from "../components/LocationLoader";

export default function App({ Component, pageProps }: AppProps) {
  const router = useRouter();
  const { events } = router;
  const [navigation, setNavigation] = useState<{ url: string; failed: boolean } | null>(null);

  useEffect(() => installStaffPageContext(), []);

  useEffect(() => {
    const start = (url: string, { shallow }: { shallow: boolean }) => {
      if (!shallow) setNavigation({ url, failed: false });
    };
    const complete = (url: string) => setNavigation((current) => current?.url === url ? null : current);
    const error = (reason: { cancelled?: boolean }, url: string) => {
      if (reason?.cancelled) {
        complete(url);
      } else {
        setNavigation((current) => current?.url === url ? { url, failed: true } : current);
      }
    };
    events.on("routeChangeStart", start);
    events.on("routeChangeComplete", complete);
    events.on("routeChangeError", error);
    return () => {
      events.off("routeChangeStart", start);
      events.off("routeChangeComplete", complete);
      events.off("routeChangeError", error);
    };
  }, [events]);

  useEffect(() => {
    const recordPageView = (url: string) => logStaffPageView(url);

    if (router.isReady) {
      recordPageView(router.asPath);
    }

    router.events.on("routeChangeComplete", recordPageView);
    return () => router.events.off("routeChangeComplete", recordPageView);
  }, [router]);

  return (
    <>
      <Component {...pageProps} />
      {navigation && (
        <aside className={navigation.failed ? "route-loading" : "route-loading route-loading--indicator"}>
          {navigation.failed ? (
            <p role="status">The page could not open. <a href={navigation.url}>Try again</a></p>
          ) : (
            <LocationLoader inline label={/^\/voter-map(?:\/|\?|$)/.test(navigation.url) ? "Opening Voter Map" : "Opening page"} />
          )}
        </aside>
      )}
      <ToastContainer
        position="top-right"
        autoClose={3500}
        newestOnTop
        closeOnClick
        pauseOnFocusLoss
        draggable
        pauseOnHover
      />
    </>
  );
}
