import { useEffect, useRef, useState } from "react";
import Checkbox from "antd/lib/checkbox";
import Form from "antd/lib/form";
import Input from "antd/lib/input";
import Modal from "antd/lib/modal";
import Select from "antd/lib/select";
import HomeOutlined from "@ant-design/icons/HomeOutlined";
import IdcardOutlined from "@ant-design/icons/IdcardOutlined";
import WarningOutlined from "@ant-design/icons/WarningOutlined";
import { toast } from "react-toastify";
import { GetPuroksByBarangay } from "../pages/api/purok";
import { getHouseholds, getVoterHousehold, postRecipient, updateRecipient } from "../pages/api/recipients";
import { extractApiErrorMessage } from "../utils/api";
import {
  HOUSEHOLD_RELATIONSHIP_OPTIONS,
  OTHER_RELATIONSHIP,
  RELATIONSHIP_MAX_LENGTH,
  RELATIONSHIP_REQUIRED_MESSAGE,
  householdRelationshipLabel,
} from "../utils/householdRelationships";
import { fullName, storedImageUrl } from "../utils/voterDisplay";
import { prepareVoterPhoto } from "../utils/voterPhoto";
import { isActive, normalize, NONE_OPTION_VALUE, toAssignedLocationId, toFilterLocationId } from "../utils/voterRegistry";
import LocationLoader from "./LocationLoader";
import VoterPhotoCamera from "./VoterPhotoCamera";
import VoterPhotoField from "./VoterPhotoField";

const PHOTO_OPTIONS = [
  { kind: "profile", field: "profile_picture", title: "Voter picture", hint: "Clear face and identification photo",
    cameraLabel: "Take voter photo", icon: IdcardOutlined, maxEdge: 1280, targetBytes: 350 * 1024, filename: "voter-photo.jpg" },
  { kind: "house", field: "house_picture", title: "House picture", hint: "Front view of the voter’s residence",
    cameraLabel: "Take house photo", icon: HomeOutlined, maxEdge: 1600, targetBytes: 500 * 1024, filename: "house-photo.jpg" },
];

const requiredField = (message, whitespace = false) => [{ required: true, message, whitespace }];

function RegistrationTextInput({ value, onChange, noValueLabel, ...inputProps }) {
  const hasNoValue = value === NONE_OPTION_VALUE;
  return (
    <div className="voter-form-input-with-choice">
      <Input {...inputProps} value={hasNoValue ? "" : value} disabled={hasNoValue}
        onChange={(event) => onChange(event.target.value)} />
      <Checkbox checked={hasNoValue}
        onChange={(event) => onChange(event.target.checked ? NONE_OPTION_VALUE : "")}>
        {noValueLabel}
      </Checkbox>
    </div>
  );
}

function DuplicateReview({ review }) {
  const panel = useRef(null);
  useEffect(() => {
    panel.current?.focus();
    panel.current?.scrollIntoView({ block: "nearest" });
  }, [review]);

  const canContinue = Boolean(review.review_token);
  return (
    <section
      className={`voter-duplicate-review${canContinue ? "" : " voter-duplicate-review--blocked"}`}
      aria-labelledby="voter-duplicate-review-title"
      ref={panel}
      tabIndex={-1}
    >
      <div className="voter-duplicate-review__heading">
        <WarningOutlined aria-hidden="true" />
        <div>
          <h3 id="voter-duplicate-review-title">{canContinue ? "Review possible duplicates" : "Voter cannot be saved yet"}</h3>
          <p>{review.message}</p>
        </div>
      </div>
      {review.matches.length > 0 && (
        <ul className="voter-duplicate-review__list" aria-label={`${review.matches.length} matching voter records`}>
          {review.matches.map((match) => (
            <li key={match.recipient_id}>
              <div className="voter-duplicate-review__identity">
                <strong>{match.name || "Unnamed voter"}</strong>
                <span>Record #{match.recipient_id}</span>
              </div>
              <div className="voter-duplicate-review__info">
                <span>Birthdate {match.birthdate || "unavailable"}</span>
                <span>{[match.barangay, match.purok].filter(Boolean).join(" · ") || "Location unassigned"}</span>
              </div>
              <div className="voter-duplicate-review__signals">
                <span>{match.name_score}% name match</span>
                {match.birthdate_match && <span>Same birthdate</span>}
                {match.voter_id_match && <span>Same voter ID</span>}
                {match.location_match > 0 && <span>{match.location_match === 2 ? "Same purok" : "Same barangay"}</span>}
                {match.blocked && <span className="voter-duplicate-review__blocked">Likely duplicate</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function HouseholdAssignment({ form, open, editing, unauthorized }) {
  const action = Form.useWatch("household_action", form);
  const relationshipChoice = Form.useWatch("household_relationship_choice", form);
  const voterId = editing?.recipient_id;
  const [membership, setMembership] = useState(null);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState(null);
  const [chosenHousehold, setChosenHousehold] = useState(null);
  const keyword = search.trim();

  useEffect(() => {
    if (!open || !voterId) return;
    const request = new AbortController();
    getVoterHousehold(voterId, request.signal).then(({ data }) => {
      if (!request.signal.aborted) setMembership({ household: data.data });
    }).catch((error) => {
      if (!request.signal.aborted && !unauthorized(error)) {
        setMembership({ error: "Current household could not be loaded." });
      }
    });
    return () => request.abort();
  }, [open, voterId, unauthorized]);

  useEffect(() => {
    if (!open || action !== "join" || (keyword.length < 2 && !/^\d$/.test(keyword))) return;
    const request = new AbortController();
    const timeout = setTimeout(() => {
      getHouseholds({ search: keyword, per_page: 20 }, request.signal).then(({ data }) => {
        if (!request.signal.aborted) setResults({ keyword, options: data.data.map((head) => ({
          value: Number(head.household_id),
          label: [fullName(head), head.barangay_name, `Household #${head.household_id}`].filter(Boolean).join(" · "),
        })) });
      }).catch((error) => {
        if (!request.signal.aborted && !unauthorized(error)) {
          setResults({ keyword, options: [], error: "Household search failed." });
        }
      });
    }, 250);
    return () => { clearTimeout(timeout); request.abort(); };
  }, [open, action, keyword, unauthorized]);

  const household = membership?.household;
  const loading = action === "join" && (keyword.length >= 2 || /^\d$/.test(keyword)) && results?.keyword !== keyword;
  const options = results?.keyword === keyword ? results.options : [];
  return (
    <section className="voter-form-section">
      <div className="voter-form-section__heading">
        <div><strong>Residence household</strong><span>Household members share one location on the voter map.</span></div>
      </div>
      {voterId && (!membership ? <LocationLoader inline label="Checking household assignment" /> : (
        <p>{membership.error || (household ? `Current household #${household.household_id}` : "No household assigned.")}</p>
      ))}
      <Form.Item label="Household assignment" name="household_action"
        rules={voterId ? [] : requiredField("Choose how to assign the voter to a household.")}>
        <Select placeholder={voterId ? "Keep current assignment" : "Choose a household assignment"} allowClear options={[
          { value: "join", label: "Select an existing household" },
          { value: "create", label: "Create a household with this voter as head" },
          ...(household || editing?.latitude != null ? [{ value: "detach", label: "Clear residence assignment" }] : []),
        ]} />
      </Form.Item>
      {action === "join" && (
        <div className="voter-form-grid voter-form-grid--two">
          <Form.Item label="Household" name="household_id" rules={[{ required: true, message: "Select a household." }]}>
            <Select showSearch filterOption={false} onSearch={setSearch} loading={loading}
              onSelect={(_, option) => setChosenHousehold(option)}
              options={chosenHousehold && !options.some(({ value }) => value === chosenHousehold.value)
                ? [...options, chosenHousehold] : options}
              placeholder="Search by household head or household number"
              notFoundContent={loading ? <LocationLoader inline label="Searching households" /> :
                results?.keyword === keyword ? (results.error || "No households found") : "Enter a name or household number"} />
          </Form.Item>
          <div>
            <Form.Item label="Relationship to household head" name="household_relationship_choice" preserve={false}
              rules={voterId ? [] : requiredField("Select the relationship to the household head.")}>
              <Select allowClear placeholder="Select relationship" options={HOUSEHOLD_RELATIONSHIP_OPTIONS} />
            </Form.Item>
            {relationshipChoice === OTHER_RELATIONSHIP && (
              <Form.Item label="Specify relationship" name="household_relationship_detail" preserve={false}
                rules={[{ required: true, whitespace: true, message: RELATIONSHIP_REQUIRED_MESSAGE }]}>
                <Input maxLength={RELATIONSHIP_MAX_LENGTH} placeholder="Enter relationship" />
              </Form.Item>
            )}
          </div>
        </div>
      )}
      {action === "create" && <p>After saving, open the household to set its residence location.</p>}
    </section>
  );
}

export default function VoterEditor({
  editing, open, canSubmit, formBarangayOptions, religionOptions, tribeOptions,
  onCancel, onAfterClose, onSaved, unauthorized,
}) {
  const [form] = Form.useForm();
  const formBarangayId = Form.useWatch("barangay_id", form);
  const [formPuroks, setFormPuroks] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [duplicateReview, setDuplicateReview] = useState(null);
  const [preparingPhoto, setPreparingPhoto] = useState(null);
  const [cameraPhoto, setCameraPhoto] = useState(null);
  const photoOperation = useRef(null);
  const previewUrls = useRef({});
  const photoActionsLocked = submitting || Boolean(preparingPhoto) || Boolean(cameraPhoto);
  const isNew = !editing?.recipient_id;
  const registrationRules = (message, whitespace) => isNew ? requiredField(message, whitespace) : [];
  const sex = normalize(editing?.sex);
  const wasDeceased = editing?.is_deceased === true;
  const initialValues = {
    precinct_no: editing?.precinct_no || "",
    voters_id_number: editing?.voters_id_number || "",
    first_name: editing?.first_name || "",
    middle_name: editing?.middle_name || "",
    last_name: editing?.last_name || "",
    extension: editing?.extension || "",
    birthdate: editing?.birthdate || "",
    occupation: editing?.occupation || "",
    barangay_id: toAssignedLocationId(editing?.barangay_id, editing?.barangay),
    purok_id: toAssignedLocationId(editing?.purok_id, editing?.purok),
    marital_status: editing?.marital_status || undefined,
    phone_number: editing?.phone_number || "",
    religion: isNew ? undefined : editing.religion || NONE_OPTION_VALUE,
    tribe_id: isNew ? undefined : editing.tribe_id || NONE_OPTION_VALUE,
    sex: sex === "female" ? "FEMALE" : sex === "male" ? "MALE" : undefined,
    status: isNew ? undefined : isActive(editing.status) ? "ACTIVE" : "INACTIVE",
    is_deceased: wasDeceased,
  };

  const formPurokOptions = [
    { value: NONE_OPTION_VALUE, label: isNew ? "No assigned purok" : "Un Assigned" },
    ...formPuroks.map((purok) => ({ value: purok.purok_id, label: purok.purok_name })),
  ];

  useEffect(() => {
    const barangayId = toAssignedLocationId(formBarangayId);
    if (!open || !barangayId) return;

    const request = new AbortController();
    GetPuroksByBarangay(barangayId, request.signal).then(({ data }) => {
      if (request.signal.aborted) return;
      const rows = Array.isArray(data?.data) ? data.data : [];
      setFormPuroks(rows);
      const selected = form.getFieldValue("purok_id");
      if (toAssignedLocationId(selected) && !rows.some((purok) => Number(purok.purok_id) === Number(selected))) {
        form.setFieldValue("purok_id", undefined);
      }
    }).catch((error) => {
      if (!request.signal.aborted && !unauthorized(error)) {
        toast.error(extractApiErrorMessage(error, "Failed to load puroks."));
      }
    });
    return () => request.abort();
  }, [open, formBarangayId, form, unauthorized]);

  useEffect(() => {
    const urls = previewUrls.current;
    return () => {
      photoOperation.current = null;
      Object.values(urls).forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  function removePhoto({ kind, field }) {
    if (photoOperation.current || photoActionsLocked) return;
    if (previewUrls.current[kind]) {
      URL.revokeObjectURL(previewUrls.current[kind]);
      delete previewUrls.current[kind];
    }
    form.setFieldValue(field, null);
    setDuplicateReview(null);
  }

  function openWebcam(kind) {
    if (photoActionsLocked) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error(window.isSecureContext
        ? "Camera access is unavailable in this browser. Choose a file."
        : "Open the app over HTTPS to use the camera, or choose a file.");
      return;
    }
    setCameraPhoto(PHOTO_OPTIONS.find((photo) => photo.kind === kind));
  }

  async function pickPhoto(kind, source) {
    if (!open || photoOperation.current || submitting) return false;
    const operation = {};
    photoOperation.current = operation;
    setPreparingPhoto(kind);
    try {
      const photo = PHOTO_OPTIONS.find((option) => option.kind === kind);
      const file = await prepareVoterPhoto(source, photo);
      if (photoOperation.current !== operation) return false;
      const url = URL.createObjectURL(file);
      if (previewUrls.current[kind]) URL.revokeObjectURL(previewUrls.current[kind]);
      previewUrls.current[kind] = url;
      form.setFieldValue(photo.field, { file, url });
      setDuplicateReview(null);
      return true;
    } catch (error) {
      if (photoOperation.current === operation) toast.error(error.message || "The photo could not be prepared.");
      return false;
    } finally {
      if (photoOperation.current === operation) {
        photoOperation.current = null;
        setPreparingPhoto(null);
      }
    }
  }

  const submit = async (vals, reviewToken = null) => {
    if (!open || submitting || photoOperation.current || cameraPhoto) return;
    const selectedBarangayId = toFilterLocationId(vals?.barangay_id);
    const selectedPurokId = toFilterLocationId(vals?.purok_id);
    const selectedTribeId = toFilterLocationId(vals?.tribe_id);
    const fd = new FormData();
    ["precinct_no","voters_id_number","first_name","middle_name","last_name","extension","birthdate","occupation","marital_status","phone_number","sex"].forEach((k) => {
      const v = vals?.[k];
      if (v !== undefined && v !== null && String(v).trim() !== "") fd.append(k, String(v).trim());
    });
    if (vals?.religion && (isNew || vals.religion !== NONE_OPTION_VALUE)) {
      fd.append("religion", String(vals.religion).trim());
    }
    if (selectedTribeId !== undefined && (selectedTribeId > 0 || isNew)) {
      fd.append("tribe_id", String(selectedTribeId));
    }
    if (selectedBarangayId === undefined) {
      form.setFields([{ name: "barangay_id", errors: ["Barangay is required."] }]);
      return;
    }
    fd.append("barangay_id", String(selectedBarangayId));
    if (selectedPurokId !== undefined) {
      fd.append("purok_id", String(selectedPurokId));
    }
    if (vals.household_action) {
      fd.append("household_action", vals.household_action);
      if (vals.household_action === "join") {
        fd.append("household_id", String(vals.household_id));
        const relationship = householdRelationshipLabel(vals.household_relationship_choice, vals.household_relationship_detail);
        if (relationship) fd.append("relationship_to_head", relationship);
      }
    }
    fd.append("status", String(vals.status || "ACTIVE"));
    if (editing?.recipient_id && typeof vals.is_deceased === "boolean" && vals.is_deceased !== wasDeceased) {
      fd.append("is_deceased", vals.is_deceased ? "1" : "0");
    }
    for (const { field } of PHOTO_OPTIONS) {
      const photo = vals[field];
      if (photo?.file) fd.append(field, photo.file);
      else if (photo === null && editing?.recipient_id) fd.append("remove_" + field, "1");
    }
    try {
      setSubmitting(true);
      let savedVoter;
      if (editing?.recipient_id) {
        const { data } = await updateRecipient(editing.recipient_id, fd);
        savedVoter = data.data;
        toast.success("Voter updated.");
      } else {
        if (reviewToken) fd.append("duplicate_review_token", reviewToken);
        await postRecipient(fd);
        toast.success("Voter added.");
      }
      await onSaved(Boolean(vals.household_action), savedVoter);
    } catch (e) {
      const review = e.response?.data;
      if (e.response?.status === 409 && review?.code === "voter_duplicate_check") {
        setDuplicateReview(review);
      } else if (!unauthorized(e)) {
        toast.error(extractApiErrorMessage(e, "Saving voter failed."));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const save = async () => {
    if (!duplicateReview) {
      form.submit();
      return;
    }
    if (!duplicateReview.review_token) return;
    const values = await form.validateFields().catch(() => null);
    if (values) await submit(values, duplicateReview.review_token);
  };

  return (
    <Modal
      title={(
        <div className="voter-form-modal-title">
          <span className="voter-form-modal-title__icon"><IdcardOutlined /></span>
          <div>
            <strong>{editing?.recipient_id ? "Edit Voter" : "Add Voter"}</strong>
            <span>{editing?.recipient_id ? "Update the voter registry information" : "Register a voter in the municipal masterlist"}</span>
          </div>
        </div>
      )}
      open={open}
      width={1180}
      centered
      className="voter-form-modal"
      wrapClassName="voter-form-modal-wrap"
      maskClosable={!submitting}
      onCancel={onCancel}
      afterClose={onAfterClose}
      onOk={save}
      okText={editing?.recipient_id ? "Update" : duplicateReview?.review_token ? "Save after review" : "Save"}
      okButtonProps={{ disabled: !canSubmit || photoActionsLocked || Boolean(duplicateReview && !duplicateReview.review_token), loading: submitting }}
      cancelButtonProps={{ disabled: submitting }}
    >
      <Form form={form} initialValues={initialValues} layout="vertical" onFinish={submit}
        scrollToFirstError={{ block: "nearest" }}
        onValuesChange={() => setDuplicateReview(null)} className="voter-form">
        {duplicateReview && <DuplicateReview review={duplicateReview} />}
        <section className="voter-form-section">
          <div className="voter-form-section__heading">
            <div>
              <strong>Registry assignment</strong>
              <span>Official voting location and registry reference</span>
            </div>
          </div>
          <div className="voter-form-grid voter-form-grid--two">
            <Form.Item label="Precinct" name="precinct_no" rules={registrationRules("Enter the precinct.", true)}>
              <Input maxLength={100} />
            </Form.Item>
            <Form.Item label="Voter's ID Number" name="voters_id_number"
              rules={registrationRules("Enter the voter's ID number.", true)}>
              <Input maxLength={120} />
            </Form.Item>
            <Form.Item label="Barangay" name="barangay_id" rules={[{ required: true, message: "Barangay is required." }]}>
              <Select
                allowClear
                showSearch
                options={isNew ? formBarangayOptions.filter(({ value }) => value !== NONE_OPTION_VALUE) : formBarangayOptions}
                optionFilterProp="label"
                onChange={() => {
                  form.setFieldValue("purok_id", undefined);
                  setFormPuroks([]);
                }}
              />
            </Form.Item>
            <Form.Item label="Purok" name="purok_id" rules={registrationRules("Select a purok.")}>
              <Select
                allowClear
                showSearch
                disabled={!formBarangayId || formBarangayId === NONE_OPTION_VALUE}
                options={formPurokOptions}
                optionFilterProp="label"
              />
            </Form.Item>
          </div>
        </section>

        <section className="voter-form-section">
          <div className="voter-form-section__heading">
            <div>
              <strong>Personal information</strong>
              <span>Legal name and contact details</span>
            </div>
          </div>
          <div className="voter-form-grid voter-form-grid--names">
            <Form.Item label="First Name" name="first_name" rules={requiredField("First name is required.", isNew)}>
              <Input maxLength={150} />
            </Form.Item>
            <Form.Item label="Middle Name" name="middle_name"
              rules={registrationRules("Enter a middle name or select No middle name.", true)}>
              {isNew ? <RegistrationTextInput maxLength={150} noValueLabel="No middle name" /> : <Input maxLength={150} />}
            </Form.Item>
            <Form.Item label="Last Name" name="last_name" rules={requiredField("Last name is required.", isNew)}>
              <Input maxLength={150} />
            </Form.Item>
          </div>
          <div className="voter-form-grid voter-form-grid--four">
            <Form.Item label="Extension" name="extension"
              rules={registrationRules("Enter a suffix or select No suffix.", true)}>
              {isNew ? <RegistrationTextInput maxLength={50} noValueLabel="No suffix" /> : <Input maxLength={50} />}
            </Form.Item>
            <Form.Item label="Birthdate" name="birthdate" rules={registrationRules("Enter the birthdate.")}>
              <Input type="date" />
            </Form.Item>
            <Form.Item label="Occupation" name="occupation" rules={registrationRules("Enter the occupation.", true)}>
              <Input maxLength={200} />
            </Form.Item>
            <Form.Item label="Marital Status" name="marital_status" rules={registrationRules("Select the marital status.")}>
              <Select allowClear options={[{ value: "SINGLE", label: "Single" }, { value: "MARRIED", label: "Married" },
                { value: "WIDOWED", label: "Widowed" }, { value: "SEPARATED", label: "Separated" }]} />
            </Form.Item>
          </div>
          <div className="voter-form-grid voter-form-grid--one">
            <Form.Item label="Phone Number" name="phone_number"
              rules={registrationRules("Enter a phone number or select No phone number.", true)}>
              {isNew ? <RegistrationTextInput maxLength={50} noValueLabel="No phone number" /> : <Input maxLength={50} />}
            </Form.Item>
          </div>
        </section>

        <section className="voter-form-section">
          <div className="voter-form-section__heading">
            <div>
              <strong>Demographic classification</strong>
              <span>Profile classifications used in voter records</span>
            </div>
          </div>
          <div className="voter-form-grid voter-form-grid--four">
            <Form.Item label="Religion" name="religion" rules={registrationRules("Select a religion or None.")}>
              <Select showSearch optionFilterProp="label" options={isNew ? religionOptions.map((option) => (
                option.value === NONE_OPTION_VALUE ? { ...option, label: "None" } : option
              )) : religionOptions} />
            </Form.Item>
            <Form.Item label="Tribe" name="tribe_id" rules={registrationRules("Select a tribe or No tribe affiliation.")}>
              <Select allowClear showSearch optionFilterProp="label" options={isNew ? tribeOptions.map((option) => (
                option.value === NONE_OPTION_VALUE ? { ...option, label: "No tribe affiliation" } : option
              )) : tribeOptions} />
            </Form.Item>
            <Form.Item label="Sex" name="sex" rules={registrationRules("Select the sex.")}>
              <Select allowClear options={[{ value: "MALE", label: "Male" }, { value: "FEMALE", label: "Female" }]} />
            </Form.Item>
            <Form.Item label="Status" name="status" rules={registrationRules("Select the voter status.")}>
              <Select options={[{ value: "ACTIVE", label: "KAPAMILYA" }, { value: "INACTIVE", label: "NON KAPAMILYA" }]} />
            </Form.Item>
          </div>
          {editing?.recipient_id && (
            <Form.Item name="is_deceased" valuePropName="checked">
              <Checkbox>Mark as deceased</Checkbox>
            </Form.Item>
          )}
        </section>

        <HouseholdAssignment form={form} open={open} editing={editing} unauthorized={unauthorized} />

        <section className="voter-form-section voter-form-section--picture">
          <div className="voter-form-section__heading">
            <div>
              <strong>Registry images</strong>
              <span>Add clear identification and residence photos</span>
            </div>
          </div>
          <div className="voter-form-photo-grid">
            {PHOTO_OPTIONS.map((photo) => (
              <Form.Item key={photo.kind} name={photo.field}
                rules={isNew ? [{
                  required: true,
                  type: "object",
                  message: photo.kind === "profile" ? "Add a voter picture." : "Add a house picture.",
                }] : []}>
                <VoterPhotoField photo={photo} required={isNew}
                  originalUrl={storedImageUrl(editing, photo.field)} locked={photoActionsLocked}
                  preparing={preparingPhoto === photo.kind} onPick={pickPhoto} onRemove={removePhoto}
                  onWebcam={openWebcam} />
              </Form.Item>
            ))}
          </div>
        </section>
      </Form>
      {open && cameraPhoto && (
        <VoterPhotoCamera label={cameraPhoto.cameraLabel} maxEdge={cameraPhoto.maxEdge}
          preparing={preparingPhoto === cameraPhoto.kind} onClose={() => setCameraPhoto(null)}
          onCapture={(video) => pickPhoto(cameraPhoto.kind, video)} />
      )}
    </Modal>
  );
}
