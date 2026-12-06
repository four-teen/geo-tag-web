import { useEffect, useRef, useState } from "react";
import Alert from "antd/lib/alert";
import Button from "antd/lib/button";
import Form from "antd/lib/form";
import InputNumber from "antd/lib/input-number";
import EnvironmentOutlined from "@ant-design/icons/EnvironmentOutlined";
import { updateHouseholdLocation } from "../pages/api/recipients";
import { extractApiErrorMessage } from "../utils/api";
import { fullName } from "../utils/voterDisplay";
import { fmtDateTime, formatCoordinate, formatLocationAccuracy, voterMapUrl } from "../utils/voterRegistry";

const EMPTY_METADATA = { location_accuracy_meters: null, location_captured_at: null };

function distanceMeters(a, b) {
  const radians = Math.PI / 180;
  const latitude = (a.latitude + b.latitude) * radians / 2;
  const north = (a.latitude - b.latitude) * radians;
  const east = (a.longitude - b.longitude) * radians * Math.cos(latitude);
  return 6371000 * Math.hypot(north, east);
}

function ResidenceForm({ household, onSaved, onCancel, redirectForSession }) {
  const [form] = Form.useForm();
  const latitude = Form.useWatch("latitude", form);
  const longitude = Form.useWatch("longitude", form);
  const [metadata, setMetadata] = useState(household.location || EMPTY_METADATA);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const requestId = useRef(0);
  const candidates = household.members.filter((member) => member.legacy_location);
  const conflicts = candidates.some(({ legacy_location: point }, i) =>
    candidates.slice(i + 1).some(({ legacy_location: other }) => distanceMeters(point, other) > 50));
  const preview = voterMapUrl(latitude, longitude);

  useEffect(() => () => { requestId.current += 1; }, []);

  const fillPoint = (point) => {
    form.setFields([
      { name: "latitude", value: point.latitude, errors: [] },
      { name: "longitude", value: point.longitude, errors: [] },
    ]);
    setMetadata(point);
  };

  const capture = () => {
    setMessage("");
    if (!window.isSecureContext || !navigator.geolocation) {
      setMessage(window.isSecureContext ? "This browser does not support GPS capture." : "GPS capture requires HTTPS or localhost.");
      return;
    }

    const current = ++requestId.current;
    setLocating(true);
    navigator.geolocation.getCurrentPosition((position) => {
      if (current !== requestId.current) return;
      const { latitude, longitude, accuracy } = position.coords;
      fillPoint({
        latitude: Number(latitude.toFixed(7)),
        longitude: Number(longitude.toFixed(7)),
        location_accuracy_meters: Number.isFinite(accuracy) ? Number(accuracy.toFixed(2)) : null,
        location_captured_at: new Date(position.timestamp).toISOString(),
      });
      setLocating(false);
    }, (error) => {
      if (current !== requestId.current) return;
      const messages = {
        1: "Allow location access in your browser and try again.",
        2: "Your device could not determine its location.",
        3: "GPS capture timed out. Try again at the residence.",
      };
      setMessage(messages[error.code] || "Unable to capture the current location.");
      setLocating(false);
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  };

  const save = async (coordinates) => {
    if (locating || saving) return;
    setMessage("");
    setSaving(true);
    try {
      const { data } = await updateHouseholdLocation(household.household_id, {
        ...coordinates,
        location_accuracy_meters: metadata.location_accuracy_meters,
        location_captured_at: metadata.location_captured_at,
      });
      onSaved(data.data);
    } catch (error) {
      if (!redirectForSession(error)) setMessage(extractApiErrorMessage(error, "Unable to save the household location."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Form form={form} layout="vertical" className="voter-form-location-card" onFinish={save}
      initialValues={household.location || {}} onValuesChange={() => setMetadata(EMPTY_METADATA)}>
      <div className="voter-form-location-toolbar">
        <div><EnvironmentOutlined /><span>Capture the point while you are at the household residence.</span></div>
        <Button icon={<EnvironmentOutlined />} onClick={capture} loading={locating} disabled={saving}>Get current location</Button>
      </div>
      {message && <Alert type="error" showIcon message={message} />}
      {candidates.length > 0 && (
        <div className="household-residence-candidates">
          <strong>Review earlier voter coordinates</strong>
          {conflicts && <Alert type="warning" showIcon message="Some earlier points are more than 50 meters apart. Verify the household location before saving." />}
          {candidates.map(({ legacy_location: point, ...member }) => (
            <div key={member.recipient_id}>
              <span>{fullName(member)} · {formatCoordinate(point.latitude)}, {formatCoordinate(point.longitude)}</span>
              <Button size="small" disabled={locating || saving} onClick={() => fillPoint(point)}>Review this point</Button>
            </div>
          ))}
        </div>
      )}
      <div className="voter-form-grid voter-form-grid--two voter-form-location-inputs">
        <Form.Item label="Latitude" name="latitude" rules={[
          { required: true, message: "Enter the latitude." },
          { type: "number", min: -90, max: 90, message: "Enter a latitude between −90 and 90." },
        ]}>
          <InputNumber controls={false} precision={7} step={0.0000001} placeholder="6.6300000" disabled={saving || locating} />
        </Form.Item>
        <Form.Item label="Longitude" name="longitude" rules={[
          { required: true, message: "Enter the longitude." },
          { type: "number", min: -180, max: 180, message: "Enter a longitude between −180 and 180." },
        ]}>
          <InputNumber controls={false} precision={7} step={0.0000001} placeholder="124.5900000" disabled={saving || locating} />
        </Form.Item>
      </div>
      {preview && <Button href={preview} target="_blank" rel="noopener noreferrer" icon={<EnvironmentOutlined />}>Preview on map</Button>}
      {metadata.location_accuracy_meters != null && <span>GPS accuracy {formatLocationAccuracy(metadata.location_accuracy_meters)}</span>}
      <div className="household-residence-actions">
        <Button onClick={onCancel} disabled={saving}>Cancel</Button>
        <Button type="primary" htmlType="submit" loading={saving} disabled={locating}>Save household location</Button>
      </div>
    </Form>
  );
}

export default function HouseholdResidence({ household, onSaved, redirectForSession }) {
  const [editing, setEditing] = useState(false);
  const point = household.location;
  return (
    <section className="household-residence" aria-label="Household residence">
      <div className="voter-form-location-toolbar">
        <div><EnvironmentOutlined /><strong>Household residence</strong></div>
        {household.can_edit_location && !editing && (
          <Button onClick={() => setEditing(true)}>{point ? "Edit location" : "Set location"}</Button>
        )}
      </div>
      {editing ? (
        <ResidenceForm household={household} onCancel={() => setEditing(false)} redirectForSession={redirectForSession}
          onSaved={(location) => { onSaved(location); setEditing(false); }} />
      ) : point ? (
        <div className="household-residence-summary">
          <span>{formatCoordinate(point.latitude)}, {formatCoordinate(point.longitude)}</span>
          {point.location_accuracy_meters != null && <span>GPS accuracy {formatLocationAccuracy(point.location_accuracy_meters)}</span>}
          {point.location_captured_at && <span>Captured {fmtDateTime(point.location_captured_at)}</span>}
          <Button href={voterMapUrl(point.latitude, point.longitude)} target="_blank" rel="noopener noreferrer" size="small">View on map</Button>
        </div>
      ) : (
        <p>{household.can_edit_location ? "Set a residence location to place this household on the voter map." : "No household residence location recorded."}</p>
      )}
    </section>
  );
}
