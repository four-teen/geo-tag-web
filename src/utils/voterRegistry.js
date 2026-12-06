export const NONE_OPTION_VALUE = "__NONE__";

export const toFilterLocationId = (value) => {
  if (value === NONE_OPTION_VALUE) return 0;
  if (value === undefined || value === null || value === "") return undefined;
  const normalized = Number(value);
  return Number.isFinite(normalized) ? normalized : undefined;
};

export const toAssignedLocationId = (...values) => {
  for (const value of values) {
    const normalized = toFilterLocationId(value);
    if (normalized === undefined) continue;
    return normalized > 0 ? normalized : undefined;
  }

  return undefined;
};

export const normalize = (v) => String(v || "").trim().toLowerCase();
export const isActive = (v) => ["active", "verified", "pending"].includes(normalize(v));

export const fmtDateTime = (v) => {
  if (!v) return "-";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "-" : d.toLocaleString("en-PH", { year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" });
};

export const coordinateValue = (value) => {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const normalized = Number(value);
  return Number.isFinite(normalized) ? normalized : null;
};
export const formatCoordinate = (value) => {
  const normalized = coordinateValue(value);
  return normalized === null ? "Not recorded" : normalized.toFixed(7);
};
export const formatLocationAccuracy = (value) => {
  const normalized = coordinateValue(value);
  if (normalized === null) return "";
  if (normalized >= 1000) return `±${(normalized / 1000).toFixed(1)} km`;
  return `±${Math.round(normalized)} m`;
};
export const voterMapUrl = (latitude, longitude) => {
  const lat = coordinateValue(latitude);
  const lng = coordinateValue(longitude);
  if (lat === null || lng === null) return "";
  const coordinateQuery = `${lat.toFixed(7)},${lng.toFixed(7)}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coordinateQuery)}`;
};
