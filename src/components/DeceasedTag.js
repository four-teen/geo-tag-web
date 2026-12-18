export default function DeceasedTag({ isDeceased }) {
  return isDeceased ? <span className="voter-deceased-tag">Deceased</span> : null;
}
