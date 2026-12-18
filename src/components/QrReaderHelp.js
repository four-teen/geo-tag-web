import Image from "next/image";
import Button from "antd/lib/button";
import Modal from "antd/lib/modal";
import styles from "../styles/QrReaderHelp.module.css";

const steps = [
  {
    title: "Scan the household QR",
    instructions: <><strong>Start camera</strong> and center the code from the house inside the frame. You can also select <strong>Choose QR image</strong> to use a clear photo.</>,
    image: "scan",
    width: 350,
    height: 496,
    alt: "QR Reader camera preview with Start camera and Choose QR image below it.",
  },
  {
    title: "Record and review assistance",
    instructions: <>Select <strong>Record assistance</strong> and pick an assistance type. Check the members receiving it, or choose <strong>Select all members</strong>. Quantity and amount apply to each selected member. Use <strong>Add another item</strong> for a different type or amount, then choose <strong>Review visit</strong> and <strong>Save visit</strong>.</>,
    image: "record",
    width: 365,
    height: 710,
    alt: "Record assistance form with household member checkboxes and per-member quantity and amount fields.",
  },
  {
    title: "Check history and scan the next house",
    instructions: <>Look for separate entries in the newest visit at the top of <strong>Assistance history</strong>. Select <strong>Show full details</strong> on a member card to see everything that person received, newest first. Select <strong>Scan next household</strong> when you’re ready to continue.</>,
    image: "history",
    width: 320,
    height: 314,
    alt: "Assistance history with the newest visit listed first under its date.",
  },
];

export default function QrReaderHelp({ open, onClose }) {
  return (
    <Modal title="How to use QR Reader" open={open} onCancel={onClose} centered width={760}
      className={styles.modal} footer={<Button onClick={onClose}>Close guide</Button>}>
      <ol className={styles.steps}>
        {steps.map(({ title, instructions, image, alt, width, height }) => (
          <li key={image}>
            <div className={styles.stepLayout}>
              <div className={styles.stepCopy}>
                <h2>{title}</h2>
                <p>{instructions}</p>
              </div>
              <Image src={`/help/qr-reader/${image}.webp`} width={width} height={height} unoptimized alt={alt} />
            </div>
          </li>
        ))}
      </ol>
    </Modal>
  );
}
