import Head from "next/head";
import Router, { useRouter } from "next/router";
import { useEffect, useState } from "react";
import { Alert, Avatar, Button, Empty, Pagination, Popover } from "antd";
import { HomeOutlined, QrcodeOutlined, TeamOutlined } from "@ant-design/icons";
import Cookies from "js-cookie";
import QRCode from "react-qr-code";
import Layout from "../layouts";
import LocationLoader from "../../components/LocationLoader";
import HouseholdDetailsModal from "../../components/HouseholdDetailsModal";
import { Auth } from "../api/auth";
import { getHouseholds } from "../api/recipients";
import { extractApiErrorMessage } from "../../utils/api";
import { getHouseholdId, HOUSEHOLDS_PATH, householdLocation } from "../../utils/householdRoutes";
import { fullName, storedImageUrl, voterInitials } from "../../utils/voterDisplay";
import styles from "../../styles/Households.module.css";

const PAGE_SIZE = 20;
const MODAL_NAVIGATION = { shallow: true, scroll: false };

function redirectForSession(error) {
  const householdId = getHouseholdId(Router.query.household);

  if (error?.response?.status === 401) {
    Cookies.remove("accessToken");
    void Router.replace(householdLocation("/", householdId));
    return true;
  }

  if (error?.response?.data?.data?.must_change_password) {
    Cookies.set("must_change_password", "1");
    void Router.replace(householdLocation("/change-password", householdId));
    return true;
  }

  return false;
}

function HouseholdQr({ householdId, headName }) {
  const url = new URL(HOUSEHOLDS_PATH + "/", window.location.origin);
  url.searchParams.set("household", String(householdId));

  return (
    <div className={styles.qr}>
      <QRCode value={url.href} size={144} level="M" role="img" title={"Household QR code for " + headName} />
      <span>Scan to view members</span>
    </div>
  );
}

function HouseholdHead({ head, onSelect }) {
  const name = fullName(head);

  return (
    <li className={styles.head}>
      <div className={styles.identity}>
        <Avatar className={styles.avatar} size={44} src={storedImageUrl(head, "profile_picture") || undefined}>
          {voterInitials(head)}
        </Avatar>
        <h3>{name}</h3>
      </div>
      <div className={styles.actions}>
        <Button
          icon={<TeamOutlined />}
          aria-label={"View members of " + name}
          onClick={() => onSelect(head.household_id)}
        >
          View members
        </Button>
        <Popover
          content={<HouseholdQr householdId={head.household_id} headName={name} />}
          placement="bottomRight"
          trigger="click"
        >
          <Button icon={<QrcodeOutlined />} aria-label={"QR code for " + name}>QR code</Button>
        </Popover>
      </div>
    </li>
  );
}

export default function HouseholdsPage() {
  const router = useRouter();
  const householdId = getHouseholdId(router.query.household);
  const [ready, setReady] = useState(false);
  const [page, setPage] = useState(1);
  const [directory, setDirectory] = useState(null);

  useEffect(() => {
    if (!router.isReady || ready) return;
    let active = true;
    Auth(HOUSEHOLDS_PATH).then((destination) => {
      if (!active) return;
      if (destination === HOUSEHOLDS_PATH) {
        setReady(true);
        return;
      }
      const resumeHouseholdId = ["/", "/change-password"].includes(destination) ? householdId : null;
      void router.replace(householdLocation(destination, resumeHouseholdId));
    });
    return () => { active = false; };
  }, [router, ready, householdId]);

  useEffect(() => {
    if (!ready) return;
    const request = new AbortController();
    getHouseholds({ page, per_page: PAGE_SIZE }, request.signal)
      .then(({ data }) => {
        if (request.signal.aborted) return;
        setDirectory({ page, heads: data.data, total: data.pagination.total, totalVoters: data.total_voters });
      })
      .catch((error) => {
        if (request.signal.aborted || redirectForSession(error)) return;
        setDirectory((current) => ({
          ...current,
          page,
          heads: [],
          error: extractApiErrorMessage(error, "Unable to load households."),
        }));
      });
    return () => request.abort();
  }, [ready, page]);

  const totals = [
    { label: "Total households", value: directory?.total, icon: <HomeOutlined /> },
    { label: "Voters in households", value: directory?.totalVoters, icon: <TeamOutlined /> },
  ];
  const selectHousehold = (id) => {
    void router.push(householdLocation(HOUSEHOLDS_PATH, id), undefined, MODAL_NAVIGATION);
  };
  const closeHousehold = () => {
    void router.replace(householdLocation(HOUSEHOLDS_PATH), undefined, MODAL_NAVIGATION);
  };

  return (
    <Layout>
      <Head><title>Households</title></Head>
      <main className="voter-registry-page">
        <header>
          <h1 className={styles.title}>Households</h1>
          <div className={styles.summaryCard} role="group" aria-label="Household totals" aria-busy={!directory}>
            {totals.map(({ label, value, icon }) => (
              <div key={label} className={styles.metric}>
                <span className={styles.metricIcon} aria-hidden="true">{icon}</span>
                <dl className={styles.metricValue}>
                  <dt>{label}</dt>
                  <dd>{value?.toLocaleString() ?? "—"}</dd>
                </dl>
              </div>
            ))}
          </div>
        </header>

        <section aria-labelledby="household-heads-heading">
          <h2 className={styles.heading} id="household-heads-heading">Household heads</h2>
          {directory?.page !== page ? (
            <LocationLoader label="Loading households" />
          ) : directory.error ? (
            <Alert type="error" message={directory.error} showIcon />
          ) : directory.heads.length ? (
            <ul className={styles.headList}>
              {directory.heads.map((entry) => (
                <HouseholdHead key={entry.household_id} head={entry} onSelect={selectHousehold} />
              ))}
            </ul>
          ) : (
            <div className={styles.state}><Empty description="No households found" /></div>
          )}

          {directory?.total > PAGE_SIZE && (
            <Pagination
              className={styles.pagination}
              current={page}
              pageSize={PAGE_SIZE}
              total={directory.total}
              onChange={setPage}
              showSizeChanger={false}
            />
          )}
        </section>
      </main>

      <HouseholdDetailsModal householdId={householdId} open={ready && Boolean(householdId)}
        onClose={closeHousehold} onSessionError={redirectForSession} />
    </Layout>
  );
}
