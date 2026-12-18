import { useEffect, useRef, useState } from "react";
import Button from "antd/lib/button";
import Modal from "antd/lib/modal";
import CameraOutlined from "@ant-design/icons/CameraOutlined";

export default function VoterPhotoCamera({ label, maxEdge, preparing, onCapture, onClose }) {
  const video = useRef(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let closed = false;
    let stream;
    const preview = video.current;

    const startCamera = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: maxEdge } },
          audio: false,
        });
        if (closed) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        preview.srcObject = stream;
        await preview.play();
        if (!closed) setReady(true);
      } catch (error) {
        if (closed) return;
        stream?.getTracks().forEach((track) => track.stop());
        setError(error.name === "NotAllowedError"
          ? "Camera access was denied. Allow camera access or choose a file."
          : "Unable to open the camera. Check that it is available or choose a file.");
      }
    };

    void startCamera();
    return () => {
      closed = true;
      stream?.getTracks().forEach((track) => track.stop());
      if (preview) preview.srcObject = null;
    };
  }, [maxEdge]);

  async function capture() {
    const preview = video.current;
    if (!ready || !preview || preparing) return;
    if (await onCapture(preview)) onClose();
  }

  return (
    <Modal title={label} open centered onCancel={onClose} width={600} keyboard={!preparing} closable={!preparing}
      maskClosable={!preparing} footer={[
        <Button key="cancel" disabled={preparing} onClick={onClose}>Cancel</Button>,
        <Button key="capture" type="primary" icon={<CameraOutlined />} disabled={!ready} loading={preparing}
          onClick={capture}>Capture photo</Button>,
      ]}>
      <div className="voter-photo-camera">
        <video ref={video} muted autoPlay playsInline aria-label="Live camera preview" hidden={Boolean(error)} />
        {error ? <p role="alert">{error}</p> : !ready && <p role="status">Opening camera…</p>}
      </div>
    </Modal>
  );
}
