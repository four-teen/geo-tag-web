import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import QRCode from "react-qr-code";
import { householdQrUrl } from "../utils/householdRoutes";
import { displayValue, fullName } from "../utils/voterDisplay";

const LABELS_PER_SHEET = 8;

export const householdQrPrintCss = `
  @page { size: A4 portrait; margin: 8mm 9mm; }
  html, body { margin: 0; padding: 0; color: #111; font-family: Arial, sans-serif; }
  *, *::before, *::after { box-sizing: border-box; }
  .qr-sheet {
    display: grid;
    width: 190mm;
    height: 278mm;
    margin: 0 auto;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: repeat(4, minmax(0, 1fr));
    gap: 3mm;
    grid-auto-flow: column;
    break-inside: avoid;
    break-after: page;
  }
  .qr-sheet:last-child { break-after: auto; }
  .qr-label {
    display: grid;
    min-width: 0;
    grid-template-rows: 44.4mm minmax(0, 1fr);
    justify-items: center;
    margin: 0;
    padding: 1.5mm 3mm 2mm;
    border: .25mm solid #9aa3af;
    text-align: center;
  }
  .qr-symbol { align-self: start; padding: 6.2mm; background: #fff; }
  .qr-symbol svg { display: block; width: 32mm; height: 32mm; shape-rendering: crispEdges; }
  .qr-caption { width: 100%; min-height: 0; }
  .qr-copy { font-size: 9pt; line-height: 1.19; overflow-wrap: anywhere; }
  .qr-name { margin: 0 0 1.4mm; font-size: 1.18em; font-weight: 700; line-height: 1.16; }
  .qr-fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1mm 2mm;
    margin: 0;
  }
  .qr-fields dt, .qr-fields dd { display: inline; margin: 0; }
  .qr-fields dt { font-weight: 700; }
`;

function HouseholdQrLabel({ record, origin }) {
  const name = fullName(record);
  const fields = [
    ["Precinct", record.precinct_no],
    ["Barangay", record.barangay_name],
    ["Purok", record.purok_name],
    ["Mobile", record.phone_number],
  ];

  return (
    <figure className="qr-label">
      <div className="qr-symbol">
        <QRCode value={householdQrUrl(record.household_id, origin)} size={128} level="M"
          bgColor="#fff" fgColor="#000" role="img" title={"Household QR code for " + name} />
      </div>
      <figcaption className="qr-caption">
        <div className="qr-copy">
          <h2 className="qr-name">{name}</h2>
          <dl className="qr-fields">
            {fields.map(([label, value]) => (
              <div key={label}><dt>{label}</dt>{" "}<dd>{displayValue(value)}</dd></div>
            ))}
          </dl>
        </div>
      </figcaption>
    </figure>
  );
}

export function HouseholdQrSheets({ records, origin, containerRef }) {
  const sheets = [];
  for (let offset = 0; offset < records.length; offset += LABELS_PER_SHEET) {
    sheets.push(
      <section className="qr-sheet" key={offset} aria-label={"Sheet " + (sheets.length + 1)}>
        {records.slice(offset, offset + LABELS_PER_SHEET).map((record) => (
          <HouseholdQrLabel key={record.household_id} record={record} origin={origin} />
        ))}
      </section>
    );
  }
  return <main ref={containerRef}>{sheets}</main>;
}

export function fitHouseholdQrCaptions(container) {
  for (const caption of container.querySelectorAll(".qr-caption")) {
    const copy = caption.firstElementChild;
    for (let size = 8.75; size >= 4.5 && copy.offsetHeight > caption.clientHeight; size -= 0.25) {
      copy.style.fontSize = size + "pt";
    }
  }
}

export default function HouseholdQrPrint({ records, onFinish }) {
  return (
    <HouseholdPrintFrame title="Household QR sheets for printing" css={householdQrPrintCss} width="210mm" height="297mm"
      prepare={fitHouseholdQrCaptions} onFinish={onFinish}>
      {(origin) => <HouseholdQrSheets records={records} origin={origin} />}
    </HouseholdPrintFrame>
  );
}

const householdQrSlipCss = `
  @page { size: 58mm 60mm; margin: 0; }
  html, body { margin: 0; padding: 0; color: #000; font-family: Arial, sans-serif; }
  .qr-slip { width: 48mm; margin: 0 auto; box-sizing: border-box; padding: 3mm 0; text-align: center; }
  .qr-slip h1 { font-size: 12pt; margin: 0 0 1mm; }
  .qr-slip p { font-size: 9pt; margin: 0; }
  .qr-slip svg { display: block; width: 32mm; height: 32mm; margin: 4mm auto; shape-rendering: crispEdges; }
`;

export function HouseholdQrSlipPrint({ householdId, onFinish }) {
  return (
    <HouseholdPrintFrame title="Household QR slip" css={householdQrSlipCss} width="58mm" height="60mm" onFinish={onFinish}>
      {(origin) => (
        <main className="qr-slip">
          <h1>Household QR</h1>
          <p>Household #{householdId}</p>
          <QRCode value={householdQrUrl(householdId, origin)} size={128} level="M"
            role="img" title="Household QR code" />
        </main>
      )}
    </HouseholdPrintFrame>
  );
}

function HouseholdPrintFrame({ title, css, width, height, prepare, onFinish, children }) {
  const iframe = useRef(null);
  const [printWindow, setPrintWindow] = useState(null);

  useEffect(() => {
    const frame = iframe.current;
    const doc = frame.contentDocument;
    doc.title = title;
    doc.documentElement.lang = "en";
    const style = doc.createElement("style");
    style.textContent = css;
    doc.head.append(style);
    setPrintWindow(frame.contentWindow);
    return () => style.remove();
  }, [css, title]);

  useEffect(() => {
    if (!printWindow) return;
    const finished = () => onFinish();
    printWindow.addEventListener("afterprint", finished, { once: true });
    const job = window.requestAnimationFrame(() => {
      try {
        prepare?.(printWindow.document.body);
        printWindow.focus();
        printWindow.print();
      } catch {
        onFinish("Unable to open print preview. Please try again.");
      }
    });
    return () => {
      window.cancelAnimationFrame(job);
      printWindow.removeEventListener("afterprint", finished);
    };
  }, [onFinish, prepare, printWindow]);

  return (
    <>
      <iframe ref={iframe} title={title} tabIndex={-1} aria-hidden="true"
        style={{ position: "fixed", left: "-10000px", top: 0, width, height, border: 0 }} />
      {printWindow && createPortal(children(window.location.origin), printWindow.document.body)}
    </>
  );
}
