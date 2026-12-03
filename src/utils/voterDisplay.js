import { getApiBaseUrl } from "./api";

export const toUpperText = (v) => String(v || "").trim().toUpperCase();
const toLowerText = (v) => String(v || "").trim().toLowerCase();
export const toProperText = (v) =>
  toLowerText(v).replace(/(^|[\s\-'])([a-z])/g, (_, start, letter) => `${start}${letter.toUpperCase()}`);

export const fmtDate = (v) => {
  if (!v) return "-";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "-" : d.toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "2-digit" });
};

export const fullName = (r) => {
  const last = toUpperText(r?.last_name);
  const first = toProperText(r?.first_name);
  const middle = toProperText(r?.middle_name);
  const extension = toUpperText(r?.extension);
  return `${last}${first ? `, ${first}` : ""}${middle ? ` ${middle}` : ""}${extension ? ` ${extension}` : ""}`.trim() || "No name";
};
export const voterInitials = (r) => {
  const first = toUpperText(r?.first_name).charAt(0);
  const last = toUpperText(r?.last_name).charAt(0);
  return `${first}${last}` || "VR";
};
export const displayValue = (value, fallback = "Not recorded") => String(value ?? "").trim() || fallback;

export const storedImageUrl = (r, field) => {
  const absolute = String(r?.[`${field}_url`] || "").trim();
  if (absolute) return absolute;
  const raw = String(r?.[field] || "").trim();
  if (!raw) return "";
  if (/^(https?:\/\/|data:)/i.test(raw)) return raw;
  const root = String(getApiBaseUrl() || "").replace(/\/api\/?$/i, "").replace(/\/+$/, "");
  return `${root}${raw.startsWith("/") ? raw : `/${raw}`}`;
};
