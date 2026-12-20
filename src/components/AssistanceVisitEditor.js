import { useEffect, useRef, useState } from "react";
import Alert from "antd/lib/alert";
import Button from "antd/lib/button";
import Checkbox from "antd/lib/checkbox";
import Form from "antd/lib/form";
import InputNumber from "antd/lib/input-number";
import Modal from "antd/lib/modal";
import Select from "antd/lib/select";
import { getAssistance, postAssistanceVisit } from "../pages/api/assistance";
import { extractApiErrorMessage } from "../utils/api";
import { createRequestId } from "../utils/requestId";
import { fullName } from "../utils/voterDisplay";
import styles from "../styles/HouseholdAssistance.module.css";
import AssistanceItem from "./AssistanceItem";
import LocationLoader from "./LocationLoader";

const INITIAL_VALUES = { items: [{}] };

function AssistanceRecipients({ options, value = [], onChange, id, ...accessibility }) {
  const allSelected = value.length === options.length;
  return (
    <div id={id} className={styles.recipients} role="group" aria-label="Household members" {...accessibility}>
      <div className={styles.recipientSummary}>
        <span aria-live="polite">{value.length} of {options.length} selected</span>
        <Button size="small" type="text"
          onClick={() => onChange(allSelected ? [] : options.map((option) => option.value))}>
          {allSelected ? "Clear selection" : "Select all members"}
        </Button>
      </div>
      <Checkbox.Group options={options} value={value} onChange={onChange} className={styles.recipientOptions} />
    </div>
  );
}

export default function AssistanceVisitEditor({ household, householdName, voter, open, onClose, onSaved, onSessionError }) {
  const [form] = Form.useForm();
  const [catalog, setCatalog] = useState(null);
  const [catalogError, setCatalogError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || draft) return;
    const request = new AbortController();
    setCatalogError("");
    getAssistance(request.signal)
      .then(({ data }) => {
        if (!request.signal.aborted) setCatalog(data.data.filter((type) => type.status === "ACTIVE"));
      })
      .catch((failure) => {
        if (!request.signal.aborted && !onSessionError(failure)) {
          setCatalogError(extractApiErrorMessage(failure, "Could not load assistance types."));
        }
      });
    return () => request.abort();
  }, [open, draft, attempt, onSessionError]);

  const types = (catalog || []).map((type) => ({ value: Number(type.assistance_id), label: type.assistance_name }));
  const members = voter ? [voter] : household.members.filter(({ profile }) => profile);
  const recipients = members.map((member) => ({
    value: Number(member.recipient_id),
    label: fullName(member),
  }));
  const memberNames = new Map(recipients.map(({ value, label }) => [value, label]));

  const review = (values) => {
    const items = voter
      ? values.items.map((item) => ({ ...item, recipient_ids: [Number(voter.recipient_id)] }))
      : values.items;
    const seen = new Set();
    for (const [index, item] of items.entries()) {
      for (const recipientId of item.recipient_ids) {
        const key = `${item.assistance_id}:${recipientId}`;
        if (seen.has(key)) {
          const field = ["items", index, voter ? "assistance_id" : "recipient_ids"];
          const message = voter ? "You already selected this assistance type."
            : `${memberNames.get(recipientId)} already has this assistance type in this visit.`;
          form.setFields([{ name: field, errors: [message] }]);
          form.scrollToField(field, { block: "nearest" });
          return;
        }
        seen.add(key);
      }
    }
    setError("");
    setDraft({ request_id: createRequestId(), items });
  };

  const save = async () => {
    if (!draft || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError("");
    try {
      const { data } = await postAssistanceVisit(household.household_id, draft);
      setDraft(null);
      setUnconfirmed(false);
      form.resetFields();
      onSaved(data.data);
    } catch (failure) {
      if (onSessionError(failure)) return;
      const status = failure.response?.status;
      const pending = !status || status === 408 || status >= 500;
      setUnconfirmed(pending);
      setError(pending
        ? "The save could not be confirmed. Retry this visit to check whether it was recorded."
        : extractApiErrorMessage(failure, "Could not record this visit."));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={draft ? "Confirm assistance" : "Record assistance"}
      destroyOnClose
      width={640}
      centered
      className={styles.editor}
      closable={!saving}
      maskClosable={false}
      keyboard={!saving}
      onCancel={onClose}
      footer={[
        <Button key="close" onClick={onClose} disabled={saving}>Close</Button>,
        draft && !unconfirmed && <Button key="back" onClick={() => { setDraft(null); setError(""); }} disabled={saving}>Back to edit</Button>,
        <Button key="confirm" type="primary" loading={saving}
          disabled={!draft && (!types.length || !recipients.length || Boolean(catalogError))} onClick={draft ? save : () => form.submit()}>
          {unconfirmed ? "Retry save" : draft ? (voter ? "Save assistance" : "Save visit")
            : (voter ? "Review assistance" : "Review visit")}
        </Button>,
      ]}
    >
      {voter ? (
        <div className={styles.selectedVoter}>
          <span>Voter record #{String(voter.recipient_id).padStart(6, "0")}</span>
          <strong>{fullName(voter)}</strong>
        </div>
      ) : (
        <p className={styles.householdName}>{householdName}</p>
      )}
      {error && <Alert message={error} type="error" showIcon className={styles.feedback} />}
      {draft ? (
        <ul className={styles.itemList} aria-label="Assistance to be recorded">
          {draft.items.flatMap((item) => item.recipient_ids.map((recipientId) => (
            <AssistanceItem
              key={`${item.assistance_id}:${recipientId}`}
              name={types.find(({ value }) => value === item.assistance_id)?.label}
              recipient={voter ? undefined : memberNames.get(recipientId)}
              quantity={item.quantity}
              amount={item.amount}
            />
          )))}
        </ul>
      ) : catalogError ? (
        <Alert type="error" showIcon message={catalogError}
          action={<Button onClick={() => setAttempt((value) => value + 1)}>Retry</Button>} />
      ) : !catalog ? (
        <LocationLoader inline label="Loading assistance types" />
      ) : !types.length ? (
        <Alert type="info" showIcon message="There are no active assistance types in the catalog." />
      ) : !recipients.length ? (
        <Alert type="info" showIcon message="There are no household members available to select." />
      ) : null}
      <Form form={form} name={voter ? `assistance-voter-${voter.recipient_id}` : "assistance-household"}
        layout="vertical" initialValues={INITIAL_VALUES} onFinish={review}
        scrollToFirstError={{ block: "nearest" }}
        hidden={Boolean(draft) || !types.length || !recipients.length || Boolean(catalogError)}>
        <Form.List name="items">
          {(fields, { add, remove }) => (
            <>
              {fields.map((field, index) => (
                <fieldset className={styles.lineEditor} key={field.key}>
                  <legend>Assistance item {index + 1}</legend>
                  <Form.Item label="Assistance type" name={[field.name, "assistance_id"]}
                    rules={[{ required: true, message: "Select an assistance type." }]}>
                    <Select showSearch optionFilterProp="label" options={types} placeholder="Select assistance" />
                  </Form.Item>
                  {!voter && (
                    <Form.Item label="Household members" name={[field.name, "recipient_ids"]}
                      rules={[{ required: true, type: "array", min: 1, message: "Select at least one household member." }]}>
                      <AssistanceRecipients options={recipients} />
                    </Form.Item>
                  )}
                  <div className={styles.lineValues}>
                    <Form.Item label={voter ? "Quantity (optional)" : "Quantity per member (optional)"} name={[field.name, "quantity"]}
                      rules={[{ type: "integer", min: 1, max: 1000000, message: "Enter a whole quantity greater than zero." }]}>
                      <InputNumber controls={false} min={1} max={1000000} className={styles.numberInput} />
                    </Form.Item>
                    <Form.Item label={voter ? "Amount (PHP, optional)" : "Amount per member (PHP, optional)"} name={[field.name, "amount"]}
                      rules={[{ pattern: /^\d+(\.\d{1,2})?$/, message: "Enter up to two decimal places." }]}>
                      <InputNumber controls={false} stringMode min="0.01" max="9999999999.99" className={styles.numberInput} />
                    </Form.Item>
                  </div>
                  {fields.length > 1 && <Button type="text" danger onClick={() => remove(field.name)}
                    aria-label={`Remove item ${index + 1}`}>Remove item</Button>}
                </fieldset>
              ))}
              <Button onClick={() => add({})} disabled={fields.length >= 20}>Add another item</Button>
            </>
          )}
        </Form.List>
      </Form>
    </Modal>
  );
}
