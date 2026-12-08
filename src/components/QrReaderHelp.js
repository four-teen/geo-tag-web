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
    instructions: <>Check the household head and members, then select <strong>Record assistance</strong>. Pick an assistance type and a recipient. Add a quantity or amount if needed. Use <strong>Add another item</strong> for a second type, then choose <strong>Review visit</strong> and <strong>Save visit</strong>.</>,
    image: "record",
    width: 368,
    height: 563,
    alt: "Record assistance form with the assistance type, recipient, quantity, and amount fields.",
  },
  {
    title: "Check history and scan the next house",
    instructions: <>Look for the saved visit at the top of <strong>Assistance history</strong> below the member cards. Visits are grouped by Philippine date. Select <strong>Scan next household</strong> when you’re ready to continue.</>,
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
