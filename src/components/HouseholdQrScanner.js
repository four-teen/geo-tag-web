import { useCallback, useEffect, useRef, useState } from "react";
import Alert from "antd/lib/alert";
import Button from "antd/lib/button";
import CameraOutlined from "@ant-design/icons/CameraOutlined";
import CheckCircleOutlined from "@ant-design/icons/CheckCircleOutlined";
import QrcodeOutlined from "@ant-design/icons/QrcodeOutlined";
import UploadOutlined from "@ant-design/icons/UploadOutlined";
import { getHouseholdIdFromQr } from "../utils/householdRoutes";
import styles from "../styles/HouseholdQrReader.module.css";

const LIVE_SCAN_INTERVAL = 140;
const GUIDE_RATIO = 0.8;

function qrText(decode, source, canvas, crop, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(crop.width, crop.height));
  const width = Math.max(1, Math.round(crop.width * scale));
  const height = Math.max(1, Math.round(crop.height * scale));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  return decode(data, width, height, { inversionAttempts: "dontInvert" })?.data;
}

export default function HouseholdQrScanner({ onScan, onScanStart, scanned }) {
  const [mode, setMode] = useState("idle");
  const [error, setError] = useState("");
  const video = useRef(null);
  const fileInput = useRef(null);
  const stream = useRef(null);
  const operation = useRef(null);
  const frame = useRef(null);

  const release = useCallback(() => {
    operation.current?.abort();
    operation.current = null;
    if (frame.current !== null) window.cancelAnimationFrame(frame.current);
    frame.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }, []);
  useEffect(() => release, [release]);

  const begin = () => {
    release();
    setError("");
    operation.current = new AbortController();
    onScanStart();
    return operation.current.signal;
  };

  const accept = (value) => {
    const id = getHouseholdIdFromQr(value, window.location.origin);
    if (id === null) {
      setError("Use a household QR code generated from this site's Households page.");
      return false;
    }
    release();
    setMode("idle");
    onScan(id);
    return true;
  };

  const stop = () => {
    release();
    setError("");
    setMode("idle");
  };

  const startCamera = async () => {
    const signal = begin();
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(window.isSecureContext
        ? "Camera access is unavailable in this browser. Choose a QR image instead."
        : "Camera access requires HTTPS or localhost. Choose a QR image instead.");
      setMode("idle");
      return;
    }

    setMode("starting");
    try {
      const feed = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
        audio: false,
      });
      if (signal.aborted) {
        feed.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = feed;
      const { default: decode } = await import("jsqr");
      if (signal.aborted) return;
      const preview = video.current;
      preview.srcObject = feed;
      await preview.play();
      if (signal.aborted) return;
      setMode("camera");

      const canvas = document.createElement("canvas");
      let lastScan = -LIVE_SCAN_INTERVAL;
      const scanFrame = (now) => {
        if (signal.aborted) return;
        if (now - lastScan >= LIVE_SCAN_INTERVAL && preview.readyState >= 2 && preview.videoWidth && preview.videoHeight) {
          lastScan = now;
          const side = Math.round(Math.min(preview.videoWidth, preview.videoHeight) * GUIDE_RATIO);
          try {
            const value = qrText(decode, preview, canvas, {
              x: (preview.videoWidth - side) / 2, y: (preview.videoHeight - side) / 2, width: side, height: side,
            }, 720);
            if (value && accept(value)) return;
          } catch {
            release();
            setMode("idle");
            setError("The camera feed could not be read. Restart the camera or choose a QR image.");
            return;
          }
        }
        frame.current = window.requestAnimationFrame(scanFrame);
      };
      frame.current = window.requestAnimationFrame(scanFrame);
    } catch (failure) {
      if (signal.aborted) return;
      release();
      setMode("idle");
      setError(failure.name === "NotAllowedError"
        ? "Camera permission was denied. Allow camera access or choose a QR image."
        : "Unable to start the camera. Check your camera or choose a QR image.");
    }
  };

  const readImage = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const signal = begin();
    setMode("image");
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      const [{ default: decode }] = await Promise.all([import("jsqr"), image.decode()]);
      if (signal.aborted) return;
      const value = qrText(decode, image, document.createElement("canvas"), {
        x: 0, y: 0, width: image.naturalWidth, height: image.naturalHeight,
      }, 1600);
      if (value) accept(value);
      else setError("No QR code was found. Choose a clear image of one household code.");
    } catch {
      if (!signal.aborted) setError("Unable to read this image. Try a clear photo or screenshot of the QR code.");
    } finally {
      URL.revokeObjectURL(url);
      if (!signal.aborted) setMode("idle");
    }
  };

  const cameraOpen = mode === "starting" || mode === "camera";
  return (
    <section className={styles.scanner} aria-labelledby="household-scanner-title">
      <div className={styles.preview} data-scanned={scanned ? "true" : undefined}>
        <video ref={video} className={styles.video} autoPlay muted playsInline aria-label="Live camera preview" />
        {mode === "camera" ? <div className={styles.guide} aria-hidden="true" /> : (
          <div className={styles.previewMessage} role="status">
            {scanned ? <CheckCircleOutlined aria-hidden="true" /> : <QrcodeOutlined aria-hidden="true" />}
            {mode === "starting" ? "Starting camera" : mode === "image" ? "Reading QR image"
              : scanned ? "QR code scanned" : "Camera off"}
          </div>
        )}
      </div>
      <div className={styles.instructions}>
        <h2 id="household-scanner-title">Scan a household QR code</h2>
        <p>Center one household code inside the frame, or choose a clear photo of the code.</p>
        <div className={styles.actions}>
          {cameraOpen ? (
            <Button onClick={stop}>Stop camera</Button>
          ) : (
            <Button type="primary" icon={<CameraOutlined />} disabled={mode === "image"} onClick={startCamera}>
              {scanned ? "Scan next household" : "Start camera"}
            </Button>
          )}
          <Button icon={<UploadOutlined />} loading={mode === "image"} onClick={() => fileInput.current?.click()}>
            Choose QR image
          </Button>
          <input ref={fileInput} type="file" accept="image/*" onChange={readImage} hidden />
        </div>
        {error && <Alert type="warning" message={error} showIcon />}
      </div>
    </section>
  );
}
