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

export function getPostSignInLocation(value, mustChangePassword = false) {
  const householdId = getHouseholdId(value);
  if (mustChangePassword) return householdLocation("/change-password", householdId);
  if (householdId && canAccessRoute(HOUSEHOLDS_PATH)) {
    return householdLocation(HOUSEHOLDS_PATH, householdId);
  }
  return { pathname: getDefaultLandingPath() };
}
