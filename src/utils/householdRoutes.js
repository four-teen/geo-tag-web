import { canAccessRoute, getDefaultLandingPath } from "./access";

export const HOUSEHOLDS_PATH = "/households";

export function getHouseholdId(value) {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export function householdLocation(pathname, householdId) {
  return householdId ? { pathname, query: { household: householdId } } : { pathname };
}

export function householdQrUrl(householdId, origin) {
  const url = new URL(HOUSEHOLDS_PATH + "/", origin);
  url.searchParams.set("household", String(householdId));
  return url.href;
}

export function getHouseholdIdFromQr(value, origin) {
  try {
    const url = new URL(value.trim());
    if (url.origin !== origin || url.username || url.password
      || ![HOUSEHOLDS_PATH, HOUSEHOLDS_PATH + "/"].includes(url.pathname)) {
      return null;
    }
    const ids = url.searchParams.getAll("household");
    return ids.length === 1 ? getHouseholdId(ids[0]) : null;
  } catch {
    return null;
  }
}

export function getPostSignInLocation(value, mustChangePassword = false) {
  const householdId = getHouseholdId(value);
  if (mustChangePassword) return householdLocation("/change-password", householdId);
  if (householdId && canAccessRoute(HOUSEHOLDS_PATH)) {
    return householdLocation(HOUSEHOLDS_PATH, householdId);
  }
  return { pathname: getDefaultLandingPath() };
}
