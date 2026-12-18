const manilaDate = new Intl.DateTimeFormat("en-PH", { dateStyle: "long", timeZone: "Asia/Manila" });
const manilaTime = new Intl.DateTimeFormat("en-PH", { timeStyle: "short", timeZone: "Asia/Manila" });

export const assistanceDate = (timestamp) => manilaDate.format(new Date(timestamp));
export const assistanceTime = (timestamp) => manilaTime.format(new Date(timestamp));

export function groupAssistanceByDate(entries) {
  const dates = new Map();
  for (const entry of entries) {
    const date = assistanceDate(entry.recorded_at);
    if (!dates.has(date)) dates.set(date, []);
    dates.get(date).push(entry);
  }
  return dates;
}
