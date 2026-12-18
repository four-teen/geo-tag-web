import { useRef } from "react";
import Button from "antd/lib/button";
import CameraOutlined from "@ant-design/icons/CameraOutlined";
import UploadOutlined from "@ant-design/icons/UploadOutlined";

export default function VoterPhotoField({
  photo, value, originalUrl, locked, preparing, onPick, onRemove, onWebcam, required, id,
  "aria-invalid": ariaInvalid, "aria-describedby": ariaDescribedBy,
}) {
  const galleryInput = useRef(null);
  const cameraInput = useRef(null);
  const preview = value === null ? "" : value?.url || originalUrl;
  const { title, hint, icon: Icon, kind, cameraLabel } = photo;

  function takePhoto() {
    if (typeof cameraInput.current?.capture === "string") {
      cameraInput.current.click();
    } else {
      onWebcam(kind);
    }
  }

  function onFileChange(event) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file) void onPick(kind, file);
  }

  return (
    <div className="voter-form-photo-card">
      <div className="voter-form-photo-card__heading">
        <Icon aria-hidden="true" />
        <div><strong>{title}{required && " (required)"}</strong><span>{hint}</span></div>
      </div>
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden disabled={locked}
        aria-label={cameraLabel} onChange={onFileChange} />
      <input ref={galleryInput} type="file" accept="image/*" hidden disabled={locked}
        aria-label={"Choose " + title.toLowerCase()} onChange={onFileChange} />
      <div className="voter-form-photo-actions">
        <Button id={id} icon={<CameraOutlined />} disabled={locked} onClick={takePhoto} aria-label={cameraLabel}
          aria-invalid={ariaInvalid} aria-describedby={ariaDescribedBy}>
          Take photo
        </Button>
        <Button icon={<UploadOutlined />} disabled={locked} onClick={() => galleryInput.current?.click()}
          aria-label={"Choose file for " + title.toLowerCase()}>
          Choose file
        </Button>
      </div>
      {preparing && <p className="voter-form-photo-status" role="status">Preparing photo…</p>}
      {preview ? (
        <div className={"voter-form-photo-preview voter-form-photo-preview--" + kind}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt={title + " preview"} />
          {value?.file && <span className="voter-form-photo-status">Ready to upload · {Math.ceil(value.file.size / 1024)} KB</span>}
          <Button danger size="small" disabled={locked} onClick={() => onRemove(photo)}>
            Remove {title.toLowerCase()}
          </Button>
        </div>
      ) : (
        <div className={"voter-form-photo-empty voter-form-photo-empty--" + kind}>
          <Icon aria-hidden="true" /><span>No {title.toLowerCase()} selected</span>
        </div>
      )}
    </div>
  );
}
