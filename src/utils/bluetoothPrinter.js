import { useEffect, useSyncExternalStore } from "react";

export const BLUETOOTH_SETTINGS_PATH = "/bluetooth-settings";
const SERIAL_PORT_PROFILE = "00001101-0000-1000-8000-00805f9b34fb";

const BLE_PRINTER_PROFILES = [
  ["49535343-fe7d-4ae5-8fa9-9fafd205e455", "49535343-8841-43f4-a8d4-ecbe34729bb3"],
  ["000018f0-0000-1000-8000-00805f9b34fb", "00002af1-0000-1000-8000-00805f9b34fb"],
  ["0000ffe0-0000-1000-8000-00805f9b34fb", "0000ffe1-0000-1000-8000-00805f9b34fb"],
];
export const BLE_PRINTER_SERVICES = BLE_PRINTER_PROFILES.map(([service]) => service);

const SELECTION_KEY = "geo-bluetooth-printer";
const listeners = new Set();
let selectedPrinter = null;
let restored = false;
let printInProgress = false;

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function updateSelection(printer) {
  selectedPrinter = printer;
  listeners.forEach((listener) => listener());
}

function restoreSelection() {
  if (restored) return;
  restored = true;
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(SELECTION_KEY));
    if (saved?.transport === "ble" && typeof saved.id === "string" && navigator.bluetooth?.getDevices) {
      updateSelection({ transport: "ble", id: saved.id, name: saved.name || "Bluetooth printer" });
    }
  } catch {
    // Printer selection still works for this page session if storage is unavailable.
  }
}

export function useBluetoothPrinter() {
  const printer = useSyncExternalStore(subscribe, () => selectedPrinter, () => null);
  useEffect(restoreSelection, []);
  return printer;
}

export function selectBluetoothPrinter(transport, device) {
  const printer = transport === "ble"
    ? { transport, device, id: device.id, name: device.name || "Bluetooth printer" }
    : { transport, device, name: "Paired Bluetooth printer" };
  restored = true;
  try {
    // Web Serial does not expose a stable device ID for restoring a specific port.
    if (printer.transport === "ble") {
      window.sessionStorage.setItem(SELECTION_KEY, JSON.stringify({
        transport: printer.transport, id: printer.id, name: printer.name,
      }));
    } else {
      window.sessionStorage.removeItem(SELECTION_KEY);
    }
  } catch {
    // Browser permissions and the in-memory selection still work.
  }
  updateSelection(printer);
}

export function canChoosePairedPrinter() {
  return typeof window !== "undefined" && window.isSecureContext
    && typeof navigator.serial?.requestPort === "function";
}

export async function choosePairedBluetoothPrinter() {
  const port = await navigator.serial.requestPort({
    filters: [{ bluetoothServiceClassId: SERIAL_PORT_PROFILE }],
  });
  if (!port.getInfo().bluetoothServiceClassId) {
    throw new BluetoothPrinterConnectionError("Select a Bluetooth serial printer from your computer’s paired devices.");
  }
  selectBluetoothPrinter("classic", port);
  return port;
}

export class BluetoothPrinterConnectionError extends Error {
  constructor(message, cause) {
    super(message, { cause });
  }
}

export async function householdQrCanvas(svg) {
  const modules = svg.viewBox.baseVal.width;
  const quietZone = 4;
  const dots = Math.max(1, Math.floor(216 / (modules + quietZone * 2)));
  const symbolSize = modules * dots;
  const square = (modules + quietZone * 2) * dots;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(square / 8) * 8;
  canvas.height = square;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Unable to prepare the QR image.");

  const source = svg.cloneNode(true);
  source.setAttribute("width", String(symbolSize));
  source.setAttribute("height", String(symbolSize));
  source.setAttribute("shape-rendering", "crispEdges");
  const blob = new Blob([new XMLSerializer().serializeToString(source)], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingEnabled = false;
    context.drawImage(image, quietZone * dots, quietZone * dots);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function createPrintBytes(canvas, householdId) {
  // ESC/POS raster images use one bit per dot, with each row padded to whole bytes.
  const bytesPerRow = canvas.width / 8;
  const { data } = canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
  const caption = new TextEncoder().encode("HOUSEHOLD QR\nHousehold #" + householdId + "\n");
  const start = [0x1b, 0x40, 0x1b, 0x61, 1];
  const raster = [0x1d, 0x76, 0x30, 0, bytesPerRow & 255, bytesPerRow >> 8, canvas.height & 255, canvas.height >> 8];
  const end = [0x0a, 0x0a, 0x0a, 0x1b, 0x61, 0];
  const imageStart = start.length + caption.length + raster.length;
  const imageSize = bytesPerRow * canvas.height;
  const printBytes = new Uint8Array(imageStart + imageSize + end.length);
  printBytes.set(start);
  printBytes.set(caption, start.length);
  printBytes.set(raster, start.length + caption.length);
  for (let pixel = 0; pixel < data.length / 4; pixel += 1) {
    if (data[pixel * 4] < 128) printBytes[imageStart + (pixel >> 3)] |= 0x80 >> (pixel % 8);
  }
  printBytes.set(end, imageStart + imageSize);
  return printBytes;
}

async function findBleOutput(server) {
  for (const [serviceId, characteristicId] of BLE_PRINTER_PROFILES) {
    try {
      const service = await server.getPrimaryService(serviceId);
      const output = await service.getCharacteristic(characteristicId);
      if (output.properties.write || output.properties.writeWithoutResponse) return output;
    } catch (error) {
      if (!["NotFoundError", "SecurityError"].includes(error.name)) throw error;
    }
  }
  throw new BluetoothPrinterConnectionError("This device did not expose a supported Bluetooth Low Energy printing channel.");
}

async function connectBlePrinter(gatt) {
  if (gatt.connected) return gatt;
  try {
    return await gatt.connect();
  } catch (error) {
    // Chromium can fail the first connection while waking a printer. Retry before sending any data.
    if (error?.name !== "NetworkError" || !/connection attempt failed/i.test(error.message)) throw error;
    await new Promise((resolve) => window.setTimeout(resolve, 400));
    return gatt.connect();
  }
}

async function writeToBle(printer, bytes) {
  const devices = printer.device ? [printer.device] : await navigator.bluetooth?.getDevices?.();
  const device = devices?.find(({ id }) => id === printer.id);
  if (!device?.gatt) throw new BluetoothPrinterConnectionError("Choose this printer again in Bluetooth Settings to restore access.");

  try {
    let output;
    try {
      output = await findBleOutput(await connectBlePrinter(device.gatt));
    } catch (error) {
      if (error instanceof BluetoothPrinterConnectionError) throw error;
      throw new BluetoothPrinterConnectionError("Could not connect over Bluetooth Low Energy. Wake the printer and disconnect it from other devices, then try again.", error);
    }
    const acknowledged = output.properties.write;
    // Twenty bytes fit the minimum BLE MTU. Pace unacknowledged writes for small printer buffers.
    for (let offset = 0; offset < bytes.length; offset += 20) {
      const chunk = bytes.subarray(offset, offset + 20);
      if (acknowledged) await output.writeValueWithResponse(chunk);
      else {
        await output.writeValueWithoutResponse(chunk);
        await new Promise((resolve) => window.setTimeout(resolve, 16));
      }
    }
    if (!acknowledged) await new Promise((resolve) => window.setTimeout(resolve, 350));
  } finally {
    if (device.gatt.connected) device.gatt.disconnect();
  }
}

async function writeToSerial(port, bytes) {
  // The baud rate is required by Web Serial, even for Bluetooth SPP links.
  try {
    await port.open({ baudRate: 9600 });
  } catch (error) {
    throw new BluetoothPrinterConnectionError("Could not open the paired printer. Turn it on and disconnect it from other devices or print apps, then try again.", error);
  }
  try {
    const writer = port.writable.getWriter();
    try {
      await writer.write(bytes);
      await writer.close();
    } finally {
      writer.releaseLock();
    }
  } finally {
    await port.close();
  }
}

export async function printHouseholdQr(printer, svg, householdId) {
  if (printInProgress) throw new Error("Wait for the current Bluetooth print job to finish.");
  printInProgress = true;
  try {
    const bytes = createPrintBytes(await householdQrCanvas(svg), householdId);
    if (printer.transport === "ble") await writeToBle(printer, bytes);
    else await writeToSerial(printer.device, bytes);
  } finally {
    printInProgress = false;
  }
}
