import { useEffect, useRef, useState } from "react";
import Button from "antd/lib/button";
import Form from "antd/lib/form";
import Input from "antd/lib/input";
import Modal from "antd/lib/modal";
import Select from "antd/lib/select";
import Upload from "antd/lib/upload";
import HomeOutlined from "@ant-design/icons/HomeOutlined";
import IdcardOutlined from "@ant-design/icons/IdcardOutlined";
import UploadOutlined from "@ant-design/icons/UploadOutlined";
import WarningOutlined from "@ant-design/icons/WarningOutlined";
import { toast } from "react-toastify";
import { GetPuroksByBarangay } from "../pages/api/purok";
import { getHouseholds, getVoterHousehold, postRecipient, updateRecipient } from "../pages/api/recipients";
import { extractApiErrorMessage } from "../utils/api";
import { fullName, storedImageUrl } from "../utils/voterDisplay";
import { isActive, normalize, NONE_OPTION_VALUE, toAssignedLocationId, toFilterLocationId } from "../utils/voterRegistry";
import LocationLoader from "./LocationLoader";

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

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
      <Form.Item label="Household assignment" name="household_action">
        <Select placeholder={voterId ? "Keep current assignment" : "Leave unassigned"} allowClear options={[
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
          <Form.Item label="Relationship to household head" name="relationship_to_head">
            <Input maxLength={80} placeholder="e.g. Spouse, child or relative" />
          </Form.Item>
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
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(() => storedImageUrl(editing, "profile_picture"));
  const [removePhoto, setRemovePhoto] = useState(false);
  const [selectedHousePhoto, setSelectedHousePhoto] = useState(null);
  const [housePhotoPreview, setHousePhotoPreview] = useState(() => storedImageUrl(editing, "house_picture"));
  const [removeHousePhoto, setRemoveHousePhoto] = useState(false);
  const sex = normalize(editing?.sex);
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
    religion: editing?.religion || NONE_OPTION_VALUE,
    tribe_id: editing?.tribe_id || NONE_OPTION_VALUE,
    sex: sex === "female" ? "FEMALE" : sex === "male" ? "MALE" : undefined,
    status: editing && !isActive(editing.status) ? "INACTIVE" : "ACTIVE",
  };

  const formPurokOptions = [
    { value: NONE_OPTION_VALUE, label: "Un Assigned" },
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
      if (selected && !rows.some((purok) => Number(purok.purok_id) === Number(selected))) {
        form.setFieldValue("purok_id", undefined);
      }
    }).catch((error) => {
      if (!request.signal.aborted && !unauthorized(error)) {
        toast.error(extractApiErrorMessage(error, "Failed to load puroks."));
      }
    });
    return () => request.abort();
  }, [open, formBarangayId, form, unauthorized]);

  const onPhotoPick = async (file) => {
    if (!file.type?.startsWith("image/")) return Upload.LIST_IGNORE;
    if (file.size > MAX_PHOTO_BYTES) {
      toast.error("Image is too large. Maximum size is 2MB.");
      return Upload.LIST_IGNORE;
    }
    setSelectedPhoto(file);
    setRemovePhoto(false);
    const reader = new FileReader();
    reader.onload = () => setPhotoPreview(String(reader.result || ""));
    reader.readAsDataURL(file);
    return false;
  };

  const clearPhoto = () => { setSelectedPhoto(null); setPhotoPreview(""); setRemovePhoto(true); };

  const onHousePhotoPick = async (file) => {
    if (!file.type?.startsWith("image/")) return Upload.LIST_IGNORE;
    if (file.size > MAX_PHOTO_BYTES) {
      toast.error("Image is too large. Maximum size is 2MB.");
      return Upload.LIST_IGNORE;
    }
    setSelectedHousePhoto(file);
    setRemoveHousePhoto(false);
    const reader = new FileReader();
    reader.onload = () => setHousePhotoPreview(String(reader.result || ""));
    reader.readAsDataURL(file);
    return false;
  };

  const clearHousePhoto = () => { setSelectedHousePhoto(null); setHousePhotoPreview(""); setRemoveHousePhoto(true); };

  const submit = async (vals, reviewToken = null) => {
    const selectedBarangayId = toFilterLocationId(vals?.barangay_id);
    const selectedPurokId = toFilterLocationId(vals?.purok_id);
    const selectedTribeId = Number(vals?.tribe_id);
    const fd = new FormData();
    ["precinct_no","voters_id_number","first_name","middle_name","last_name","extension","birthdate","occupation","marital_status","phone_number","sex"].forEach((k) => {
      const v = vals?.[k];
      if (v !== undefined && v !== null && String(v).trim() !== "") fd.append(k, String(v).trim());
    });
    if (vals?.religion && vals.religion !== NONE_OPTION_VALUE) {
      fd.append("religion", String(vals.religion).trim());
    }
    if (Number.isFinite(selectedTribeId) && selectedTribeId > 0) {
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
        if (vals.relationship_to_head?.trim()) fd.append("relationship_to_head", vals.relationship_to_head.trim());
      }
    }
    fd.append("status", String(vals.status || "ACTIVE"));
    if (selectedPhoto) fd.append("profile_picture", selectedPhoto);
    if (removePhoto) fd.append("remove_profile_picture", "1");
    if (selectedHousePhoto) fd.append("house_picture", selectedHousePhoto);
    if (removeHousePhoto) fd.append("remove_house_picture", "1");
    try {
      setSubmitting(true);
      if (editing?.recipient_id) {
        await updateRecipient(editing.recipient_id, fd);
        toast.success("Voter updated.");
      } else {
        if (reviewToken) fd.append("duplicate_review_token", reviewToken);
        await postRecipient(fd);
        toast.success("Voter added.");
      }
      await onSaved(Boolean(vals.household_action));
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
      okButtonProps={{ disabled: !canSubmit || Boolean(duplicateReview && !duplicateReview.review_token), loading: submitting }}
      cancelButtonProps={{ disabled: submitting }}
    >
      <Form form={form} initialValues={initialValues} layout="vertical" onFinish={submit}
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
            <Form.Item label="Precinct" name="precinct_no"><Input maxLength={100} /></Form.Item>
            <Form.Item label="Voter's ID Number" name="voters_id_number"><Input maxLength={120} /></Form.Item>
            <Form.Item label="Barangay" name="barangay_id" rules={[{ required: true, message: "Barangay is required." }]}>
              <Select
                allowClear
                showSearch
                options={formBarangayOptions}
                optionFilterProp="label"
                onChange={() => {
                  form.setFieldValue("purok_id", undefined);
                  setFormPuroks([]);
                }}
              />
            </Form.Item>
            <Form.Item label="Purok" name="purok_id">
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
            <Form.Item label="First Name" name="first_name" rules={[{ required: true, message: "First name is required." }]}><Input maxLength={150} /></Form.Item>
            <Form.Item label="Middle Name" name="middle_name"><Input maxLength={150} /></Form.Item>
            <Form.Item label="Last Name" name="last_name" rules={[{ required: true, message: "Last name is required." }]}><Input maxLength={150} /></Form.Item>
          </div>
          <div className="voter-form-grid voter-form-grid--four">
            <Form.Item label="Extension" name="extension"><Input maxLength={50} /></Form.Item>
            <Form.Item label="Birthdate" name="birthdate"><Input type="date" /></Form.Item>
            <Form.Item label="Occupation" name="occupation"><Input maxLength={200} /></Form.Item>
            <Form.Item label="Marital Status" name="marital_status"><Select allowClear options={[{ value: "SINGLE", label: "Single" }, { value: "MARRIED", label: "Married" }, { value: "WIDOWED", label: "Widowed" }, { value: "SEPARATED", label: "Separated" }]} /></Form.Item>
          </div>
          <div className="voter-form-grid voter-form-grid--one">
            <Form.Item label="Phone Number" name="phone_number"><Input maxLength={50} /></Form.Item>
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
            <Form.Item label="Religion" name="religion"><Select showSearch options={religionOptions} optionFilterProp="label" /></Form.Item>
            <Form.Item label="Tribe" name="tribe_id"><Select allowClear showSearch options={tribeOptions} optionFilterProp="label" /></Form.Item>
            <Form.Item label="Sex" name="sex"><Select allowClear options={[{ value: "MALE", label: "Male" }, { value: "FEMALE", label: "Female" }]} /></Form.Item>
            <Form.Item label="Status" name="status"><Select options={[{ value: "ACTIVE", label: "KAPAMILYA" }, { value: "INACTIVE", label: "NON KAPAMILYA" }]} /></Form.Item>
          </div>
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
            <div className="voter-form-photo-card">
              <div className="voter-form-photo-card__heading">
                <IdcardOutlined />
                <div><strong>Voter picture</strong><span>Clear face and identification photo</span></div>
              </div>
              <Form.Item>
                <Upload accept="image/*" beforeUpload={onPhotoPick} onRemove={() => { clearPhoto(); return true; }} maxCount={1} fileList={selectedPhoto ? [selectedPhoto] : []}>
                  <Button block icon={<UploadOutlined />}>Select voter picture</Button>
                </Upload>
              </Form.Item>
              {photoPreview ? (
                <div className="voter-form-photo-preview voter-form-photo-preview--profile">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photoPreview} alt="Voter preview" />
                  <Button danger size="small" onClick={clearPhoto}>Remove voter picture</Button>
                </div>
              ) : (
                <div className="voter-form-photo-empty voter-form-photo-empty--profile"><IdcardOutlined /><span>No voter picture selected</span></div>
              )}
            </div>

            <div className="voter-form-photo-card">
              <div className="voter-form-photo-card__heading">
                <HomeOutlined />
                <div><strong>House picture</strong><span>Front view of the voter&apos;s residence</span></div>
              </div>
              <Form.Item>
                <Upload accept="image/*" beforeUpload={onHousePhotoPick} onRemove={() => { clearHousePhoto(); return true; }} maxCount={1} fileList={selectedHousePhoto ? [selectedHousePhoto] : []}>
                  <Button block icon={<UploadOutlined />}>Select house picture</Button>
                </Upload>
              </Form.Item>
              {housePhotoPreview ? (
                <div className="voter-form-photo-preview voter-form-photo-preview--house">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={housePhotoPreview} alt="House preview" />
                  <Button danger size="small" onClick={clearHousePhoto}>Remove house picture</Button>
                </div>
              ) : (
                <div className="voter-form-photo-empty voter-form-photo-empty--house"><HomeOutlined /><span>No house picture selected</span></div>
              )}
            </div>
          </div>
        </section>
      </Form>
    </Modal>
  );
}
