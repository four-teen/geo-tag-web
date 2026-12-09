import Head from "next/head";
import { useRouter } from "next/router";
import { useEffect, useRef, useState } from "react";
import PrinterOutlined from "@ant-design/icons/PrinterOutlined";
import SearchOutlined from "@ant-design/icons/SearchOutlined";
import Button from "antd/lib/button";
import LocationLoader from "../../components/LocationLoader";
import styles from "../../styles/BluetoothSettings.module.css";
import {
  BLE_PRINTER_SERVICES,
  BLUETOOTH_SETTINGS_PATH,
  BluetoothPrinterConnectionError,
  canChoosePairedPrinter,
  choosePairedBluetoothPrinter,
  selectBluetoothPrinter,
  useBluetoothPrinter,
} from "../../utils/bluetoothPrinter";
import { Auth } from "../api/auth";
import Layout from "../layouts";

const discoveryOptions = [
  {
    key: "ble",
    title: "Nearby Bluetooth devices",
    description: "Find devices that are nearby and discoverable over Bluetooth Low Energy (BLE).",
    buttonLabel: "Find nearby devices",
    icon: SearchOutlined,
  },
  {
    key: "classic",
    title: "Paired Bluetooth printers",
    description: "For a Bluetooth Classic printer, pair it in your computer’s Bluetooth settings first, then choose it here.",
    buttonLabel: "Choose a paired printer",
    icon: PrinterOutlined,
  },
];

function discoveryError(error) {
  if (error instanceof BluetoothPrinterConnectionError) return { text: error.message, error: true };
  switch (error?.name) {
    case "NotFoundError":
    case "AbortError":
      return { text: "No device was selected. Check that it is powered on and try again." };
    case "NotAllowedError":
    case "SecurityError":
      return { text: "Device access was blocked. Check this site’s browser permissions.", error: true };
    case "NotSupportedError":
      return { text: "This browser or operating system does not support this device picker.", error: true };
    default:
      return { text: "The device picker could not open. Check that Bluetooth is on and try again.", error: true };
  }
}

function DeviceDiscovery() {
  const printer = useBluetoothPrinter();
  const [browser, setBrowser] = useState(null);
  const [bleAvailability, setBleAvailability] = useState(null);
  const [bleDevices, setBleDevices] = useState([]);
  const [serialPorts, setSerialPorts] = useState([]);
  const [pending, setPending] = useState(null);
  const [notice, setNotice] = useState(null);
  const chooserBusy = useRef(false);
  const active = useRef(false);

  useEffect(() => {
    active.current = true;
    const secure = window.isSecureContext;
    const bluetooth = secure ? navigator.bluetooth : undefined;
    const serial = secure ? navigator.serial : undefined;
    setBrowser({
      secure,
      ble: typeof bluetooth?.requestDevice === "function",
      classic: canChoosePairedPrinter(),
    });

    const updateAvailability = () => {
      bluetooth?.getAvailability?.().then((available) => {
        if (active.current) setBleAvailability(available);
      }).catch(() => {});
    };
    updateAvailability();
    window.addEventListener("focus", updateAvailability);
    bluetooth?.addEventListener?.("availabilitychanged", updateAvailability);

    bluetooth?.getDevices?.().then((devices) => {
      if (active.current) {
        setBleDevices((current) => [...new Map([...devices, ...current].map((device) => [device.id, device])).values()]);
      }
    }).catch(() => {});

    serial?.getPorts?.().then((ports) => {
      if (active.current) {
        const bluetoothPorts = ports.filter((port) => port.getInfo().bluetoothServiceClassId);
        setSerialPorts((current) => [...new Set([...bluetoothPorts, ...current])]);
      }
    }).catch(() => {});

    return () => {
      active.current = false;
      window.removeEventListener("focus", updateAvailability);
      bluetooth?.removeEventListener?.("availabilitychanged", updateAvailability);
    };
  }, []);

  async function chooseDevice(mode) {
    if (!browser?.[mode] || chooserBusy.current) return;
    chooserBusy.current = true;
    setPending(mode);
    setNotice(null);

    try {
      if (mode === "ble") {
        const device = await navigator.bluetooth.requestDevice({
          acceptAllDevices: true,
          optionalServices: BLE_PRINTER_SERVICES,
        });
        if (!active.current) return;
        setBleDevices((current) => current.some(({ id }) => id === device.id) ? current : [...current, device]);
        setNotice({ text: "Device access granted. If this is your printer, select Use for printing below." });
      } else {
        const port = await choosePairedBluetoothPrinter();
        if (!active.current) return;
        setSerialPorts((current) => current.includes(port) ? current : [...current, port]);
        setNotice({ text: "Paired Bluetooth printer selected for printing." });
      }
    } catch (error) {
      if (active.current) setNotice(discoveryError(error));
    } finally {
      chooserBusy.current = false;
      if (active.current) setPending(null);
    }
  }

  if (!browser) return <LocationLoader compact label="Checking browser support" />;

  const deviceCount = bleDevices.length + serialPorts.length;
  return (
    <>
      {!browser.secure ? (
        <p className={styles.banner} role="status">Open GEO TAG APP over HTTPS to use the device pickers. For local testing on the same device, localhost also works.</p>
      ) : !browser.ble && !browser.classic ? (
        <p className={styles.banner} role="status">This browser does not offer device discovery here. Try Chrome, or pair the printer in your device’s Bluetooth settings and use its print service.</p>
      ) : null}
      <div className={styles.options}>
        {discoveryOptions.map(({ key, title, description, buttonLabel, icon: Icon }) => (
          <section key={key} className={styles.option} aria-labelledby={key + "-heading"}>
            <span className={styles.icon}><Icon aria-hidden="true" /></span>
            <h2 id={key + "-heading"}>{title}</h2>
            <p>{description}</p>
            {browser.secure && !browser[key] && (
              <p className={styles.hint}>{key === "classic"
                ? "This picker requires a supported desktop browser. On Android, use a compatible print service."
                : "This browser does not expose Bluetooth Low Energy discovery."}</p>
            )}
            {key === "ble" && browser.ble && bleAvailability === false && (
              <p className={styles.hint}>Bluetooth appears unavailable. Check that your adapter is on and allowed by your browser.</p>
            )}
            <Button type={key === "ble" ? "primary" : "default"} icon={<Icon aria-hidden="true" />}
              className={styles.action} disabled={!browser[key] || (pending !== null && pending !== key)}
              loading={pending === key} onClick={() => chooseDevice(key)}>
              {buttonLabel}
            </Button>
          </section>
        ))}
      </div>
      <div role="status" aria-live="polite" aria-atomic="true">
        {(pending || notice) && (
          <p className={styles.banner} data-error={notice?.error || undefined}>
            {pending ? "Select a device in the browser’s picker." : notice.text}
          </p>
        )}
      </div>
      <section className={styles.devices} aria-labelledby="bluetooth-devices-heading">
        <h2 id="bluetooth-devices-heading">Allowed devices</h2>
        {printer && (
          <p className={styles.selectedPrinter} role="status">
            <strong>Selected printer</strong> {printer.name}
          </p>
        )}
        <p>{deviceCount ? "These devices have browser permission and may be offline." : "Devices appear here after you select them in a picker."}</p>
        {deviceCount > 0 && (
          <ul className={styles.deviceList}>
            {bleDevices.map((device) => (
              <li key={device.id}>
                <div className={styles.deviceName}>
                  <strong>{device.name || "Unnamed Bluetooth device"}</strong>
                  <span>Bluetooth Low Energy</span>
                </div>
                {printer?.transport === "ble" && printer.id === device.id ? (
                  <span className={styles.selectedTag}>Selected</span>
                ) : (
                  <Button className={styles.selectButton} onClick={() => selectBluetoothPrinter("ble", device)}
                    aria-label={"Use " + (device.name || "unnamed Bluetooth device") + " for printing"}>
                    Use for printing
                  </Button>
                )}
              </li>
            ))}
            {serialPorts.map((port, index) => (
              <li key={"serial-" + index}>
                <strong>Bluetooth serial device {index + 1}</strong>
                <span>{printer?.transport === "classic" && printer.device === port ? "Selected for printing" : "Bluetooth Classic"}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export default function BluetoothSettingsPage() {
  const { isReady, replace } = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!isReady) return;
    let active = true;
    Auth(BLUETOOTH_SETTINGS_PATH).then((destination) => {
      if (!active) return;
      if (destination === BLUETOOTH_SETTINGS_PATH) setReady(true);
      else void replace(destination);
    });
    return () => { active = false; };
  }, [isReady, replace]);

  return (
    <Layout>
      <Head><title>Bluetooth Settings</title></Head>
      <main className={'voter-registry-page ' + styles.page}>
        <header className={styles.header}>
          <h1>Bluetooth Settings</h1>
          <p>Find nearby Bluetooth devices or allow access to a paired printer.</p>
        </header>
        {ready ? <DeviceDiscovery /> : <LocationLoader compact label="Opening Bluetooth Settings" />}
      </main>
    </Layout>
  );
}
