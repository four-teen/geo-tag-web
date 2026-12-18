import Head from "next/head";
import Link from "next/link";
import Router, { useRouter } from "next/router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Avatar, Button, Checkbox, Empty, Input, Pagination, Popover } from "antd";
import { DownloadOutlined, HomeOutlined, PrinterOutlined, QrcodeOutlined, SearchOutlined, TeamOutlined } from "@ant-design/icons";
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
        <div className={styles.headName}>
          <h3>{name}</h3>
          <span>{[`Household #${head.household_id}`, head.barangay_name].filter(Boolean).join(" · ")}</span>
          {head.matching_member && <small>Matching member · {fullName(head.matching_member)}</small>}
        </div>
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
  const [{ page, search }, setQuery] = useState({ page: 1, search: "" });
  const [searchInput, setSearchInput] = useState("");
  const [directory, setDirectory] = useState(null);
  const [summary, setSummary] = useState(null);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState(() => new Set());
  const [printLoading, setPrintLoading] = useState(false);
  const [printRecords, setPrintRecords] = useState(null);
  const [printError, setPrintError] = useState("");
  const printRequest = useRef(null);
  useEffect(() => () => printRequest.current?.abort(), []);

  const results = directory?.page === page && directory.search === search ? directory : null;
  const pageIds = results?.heads.map((head) => head.household_id) ?? [];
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
    const params = { page, per_page: PAGE_SIZE };
    if (search) Object.assign(params, { search, search_members: 1 });
    getHouseholds(params, request.signal)
      .then(({ data }) => {
        if (request.signal.aborted) return;
        setDirectory({ page, search, heads: data.data, total: data.pagination.total });
        if (!search) setSummary({ total: data.pagination.total, totalVoters: data.total_voters });
      })
      .catch((error) => {
        if (request.signal.aborted || redirectForSession(error)) return;
        setDirectory({
          page, search, heads: [],
          error: extractApiErrorMessage(error, "Unable to load households."),
        });
      });
    return () => request.abort();
  }, [ready, page, search, retry]);

  const totals = [
    { label: "Total households", value: summary?.total, icon: <HomeOutlined /> },
    { label: "Voters in households", value: summary?.totalVoters, icon: <TeamOutlined /> },
  ];
  const updateSearch = (value) => {
    const nextSearch = value.trim();
    if (page !== 1 || search !== nextSearch) setQuery({ page: 1, search: nextSearch });
  };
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
          <div className={styles.summaryCard} role="group" aria-label="Household totals" aria-busy={!search && !summary && !results?.error}>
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
          <form className={styles.directorySearch} role="search" aria-label="Household directory"
            onSubmit={(event) => { event.preventDefault(); updateSearch(searchInput); }}>
            <Input size="large" allowClear maxLength={100} value={searchInput}
              aria-label="Search by household head, member name or household number"
              placeholder="Head or member name, or household number"
              onChange={(event) => {
                const value = event.target.value;
                setSearchInput(value);
                if (!value && search) updateSearch("");
              }} />
            <Button type="primary" size="large" icon={<SearchOutlined />} htmlType="submit" disabled={!ready}>Search</Button>
          </form>
          {search && results?.total > 0 && (
            <p className={styles.resultCount} role="status">
              {results.total.toLocaleString()} {results.total === 1 ? "matching household" : "matching households"}
            </p>
          )}
          {printError && <Alert type="error" message={printError} showIcon className={styles.printError} />}
          {!results ? (
            <LocationLoader label={search ? "Searching households" : "Loading households"} />
          ) : results.error ? (
            <Alert type="error" message={results.error} showIcon action={<Button onClick={() => {
              setDirectory(null);
              setRetry((attempt) => attempt + 1);
            }}>Retry</Button>} />
          ) : results.heads.length ? (
            <ul className={styles.headList}>
              {results.heads.map((entry) => (
                <HouseholdHead key={entry.household_id} head={entry} onSelect={selectHousehold}
                  selectedForPrint={selected.has(entry.household_id)} onTogglePrint={togglePrint} printing={printing} printer={printer} />
              ))}
            </ul>
          ) : (
            <div className={styles.state}><Empty description={search ? "No households match this search" : "No households found"} /></div>
          )}

          {results?.total > PAGE_SIZE && (
            <Pagination
              className={styles.pagination}
              current={page}
              pageSize={PAGE_SIZE}
              total={results.total}
              onChange={(nextPage) => setQuery({ page: nextPage, search })}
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
