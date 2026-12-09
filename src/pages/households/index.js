import Head from "next/head";
import Link from "next/link";
import Router, { useRouter } from "next/router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Avatar, Button, Checkbox, Empty, Pagination, Popover } from "antd";
import { DownloadOutlined, HomeOutlined, PrinterOutlined, QrcodeOutlined, TeamOutlined } from "@ant-design/icons";
import Cookies from "js-cookie";
import QRCode from "react-qr-code";
import Layout from "../layouts";
import LocationLoader from "../../components/LocationLoader";
import HouseholdDetailsModal from "../../components/HouseholdDetailsModal";
import HouseholdQrPrint, { HouseholdQrSlipPrint } from "../../components/HouseholdQrPrint";
import { Auth } from "../api/auth";
import { getHouseholdQrLabels, getHouseholds } from "../api/recipients";
import { extractApiErrorMessage } from "../../utils/api";
import {
  BLUETOOTH_SETTINGS_PATH,
  BluetoothPrinterConnectionError,
  canChoosePairedPrinter,
  choosePairedBluetoothPrinter,
  householdQrCanvas,
  printHouseholdQr,
  useBluetoothPrinter,
} from "../../utils/bluetoothPrinter";
import { getHouseholdId, HOUSEHOLDS_PATH, householdLocation, householdQrUrl } from "../../utils/householdRoutes";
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

function HouseholdQr({ householdId, headName, printer }) {
  const qr = useRef(null);
  const busy = useRef(false);
  const [action, setAction] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const finishSystemPrint = useCallback((message) => {
    busy.current = false;
    setAction(null);
    if (message) setFeedback({ message, error: true });
  }, []);

  async function handleQrAction(mode) {
    if (busy.current || !qr.current || (mode === "print" && !printer)) return;
    busy.current = true;
    setAction(mode);
    if (mode !== "paired") setFeedback(null);
    if (mode === "system") return;
    try {
      if (mode === "print") {
        await printHouseholdQr(printer, qr.current, householdId);
        setFeedback({ message: "Sent to the Bluetooth printer. Check the printed slip." });
      } else if (mode === "paired") {
        await choosePairedBluetoothPrinter();
        setFeedback({ message: "Paired printer selected. Tap Print Bluetooth QR to send this slip." });
      } else {
        const image = await householdQrCanvas(qr.current);
        const download = document.createElement("a");
        download.download = "household-qr-" + householdId + ".png";
        download.href = image.toDataURL("image/png");
        download.click();
      }
    } catch (error) {
      if (mode === "paired" && ["NotFoundError", "AbortError"].includes(error?.name)) {
        setFeedback({ message: "No paired printer was selected.", connection: true });
      } else {
        const message = mode === "download" ? "Unable to download the QR image."
          : error?.message || "Check that the Bluetooth printer is powered on and try again.";
        setFeedback({ message, error: true, connection: mode === "paired" || error instanceof BluetoothPrinterConnectionError });
      }
    } finally {
      busy.current = false;
      setAction(null);
    }
  }

  return (
    <div className={styles.qr}>
      <QRCode ref={qr} value={householdQrUrl(householdId, window.location.origin)} size={144} level="M"
        role="img" title={"Household QR code for " + headName} />
      <p>Scan to view members</p>
      {printer ? (
        <p className={styles.qrPrinter}>{printer.name}</p>
      ) : (
        <Link href={BLUETOOTH_SETTINGS_PATH}>Select a printer in Bluetooth Settings</Link>
      )}
      <Button type="primary" icon={<PrinterOutlined />} loading={action === "print"}
        disabled={!printer || (action !== null && action !== "print")} onClick={() => handleQrAction("print")}>
        Print Bluetooth QR
      </Button>
      {feedback?.connection && canChoosePairedPrinter() && (
        <Button onClick={() => handleQrAction("paired")} loading={action === "paired"} disabled={action !== null && action !== "paired"}>
          Choose paired printer
        </Button>
      )}
      <div className={styles.qrFallbacks}>
        <Button type="link" loading={action === "system"} disabled={action !== null && action !== "system"}
          onClick={() => handleQrAction("system")}>Print with system</Button>
        <Button type="link" icon={<DownloadOutlined />} loading={action === "download"}
          disabled={action !== null && action !== "download"} onClick={() => handleQrAction("download")}>
          Download QR image
        </Button>
      </div>
      {action === "system" && <HouseholdQrSlipPrint householdId={householdId} onFinish={finishSystemPrint} />}
      {feedback && (
        <p className={styles.qrFeedback} role={feedback.error ? "alert" : "status"}>
          {feedback.message}
        </p>
      )}
    </div>
  );
}

function HouseholdHead({ head, onSelect, selectedForPrint, onTogglePrint, printing, printer }) {
  const name = fullName(head);

  return (
    <li className={styles.head}>
      <div className={styles.identity}>
        <Checkbox checked={selectedForPrint} disabled={printing} aria-label={"Select " + name + " for printing"}
          onChange={(event) => onTogglePrint([head.household_id], event.target.checked)} />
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
          content={<HouseholdQr householdId={head.household_id} headName={name} printer={printer} />}
          placement="bottomRight"
          trigger="click"
        >
          <Button icon={<QrcodeOutlined />} aria-label={"QR and print options for " + name}>QR &amp; print</Button>
        </Popover>
      </div>
    </li>
  );
}

export default function HouseholdsPage() {
  const router = useRouter();
  const printer = useBluetoothPrinter();
  const householdId = getHouseholdId(router.query.household);
  const [ready, setReady] = useState(false);
  const [page, setPage] = useState(1);
  const [directory, setDirectory] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [printLoading, setPrintLoading] = useState(false);
  const [printRecords, setPrintRecords] = useState(null);
  const [printError, setPrintError] = useState("");
  const printRequest = useRef(null);
  useEffect(() => () => printRequest.current?.abort(), []);

  const pageIds = directory?.page === page ? directory.heads.map((head) => head.household_id) : [];
  const selectedOnPage = pageIds.filter((id) => selected.has(id)).length;
  const printing = printLoading || Boolean(printRecords);
  const togglePrint = (ids, checked) => {
    setSelected((previous) => {
      const next = new Set(previous);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  };
  const finishPrint = useCallback((message) => {
    setPrintRecords(null);
    if (message) setPrintError(message);
  }, []);
  const preparePrint = async () => {
    if (printRequest.current || printing || !selected.size) return;
    const request = new AbortController();
    printRequest.current = request;
    setPrintLoading(true);
    setPrintError("");
    try {
      const labels = await getHouseholdQrLabels([...selected], request.signal);
      if (!request.signal.aborted) setPrintRecords(labels);
    } catch (error) {
      if (!request.signal.aborted && !redirectForSession(error)) {
        setPrintError(extractApiErrorMessage(error, "Unable to prepare household QR sheets."));
      }
    } finally {
      printRequest.current = null;
      if (!request.signal.aborted) setPrintLoading(false);
    }
  };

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
          <div className={styles.directoryHeader}>
            <h2 className={styles.heading} id="household-heads-heading">Household heads</h2>
            <div className={styles.printControls}>
              <Checkbox checked={pageIds.length > 0 && selectedOnPage === pageIds.length}
                indeterminate={selectedOnPage > 0 && selectedOnPage < pageIds.length}
                disabled={!pageIds.length || printing}
                onChange={(event) => togglePrint(pageIds, event.target.checked)}>Select this page</Checkbox>
              <span className={styles.printSelection} role="status">{selected.size} selected</span>
              {selected.size > 0 && (
                <Button type="link" disabled={printing} onClick={() => setSelected(new Set())}>Clear</Button>
              )}
              <Button type="primary" icon={<PrinterOutlined />} disabled={!selected.size}
                loading={printing} onClick={preparePrint}>Print A4 QR sheets</Button>
            </div>
          </div>
          {printError && <Alert type="error" message={printError} showIcon className={styles.printError} />}
          {directory?.page !== page ? (
            <LocationLoader label="Loading households" />
          ) : directory.error ? (
            <Alert type="error" message={directory.error} showIcon />
          ) : directory.heads.length ? (
            <ul className={styles.headList}>
              {directory.heads.map((entry) => (
                <HouseholdHead key={entry.household_id} head={entry} onSelect={selectHousehold}
                  selectedForPrint={selected.has(entry.household_id)} onTogglePrint={togglePrint} printing={printing} printer={printer} />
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
      {printRecords && <HouseholdQrPrint records={printRecords} onFinish={finishPrint} />}
    </Layout>
  );
}
