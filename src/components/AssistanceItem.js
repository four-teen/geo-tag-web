import styles from "../styles/HouseholdAssistance.module.css";

const pesos = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

export default function AssistanceItem({ name, recipient, quantity, amount }) {
  return (
    <li className={styles.item}>
      <strong>{name}</strong>
      <span>{[
        recipient,
        quantity == null ? null : `Qty ${quantity}`,
        amount == null ? null : pesos.format(Number(amount)),
      ].filter(Boolean).join(" · ")}</span>
    </li>
  );
}
