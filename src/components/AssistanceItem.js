import styles from "../styles/HouseholdAssistance.module.css";
import { assistanceTime } from "../utils/assistanceDisplay";

const pesos = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

export default function AssistanceItem({ name, recipient, quantity, amount, recordedAt }) {
  const details = [
    recipient,
    quantity == null ? null : `Qty ${quantity}`,
    amount == null ? null : pesos.format(Number(amount)),
  ].filter(Boolean).join(" · ");

  return (
    <li className={styles.item}>
      <div className={styles.itemHeading}>
        <strong>{name}</strong>
        {recordedAt && <time dateTime={recordedAt}>{assistanceTime(recordedAt)}</time>}
      </div>
      {details && <span>{details}</span>}
    </li>
  );
}
