export const SULTAN_KUDARAT_ROAD_SOURCE = {
  attribution: "© OpenStreetMap contributors",
  attributionUrl: "https://www.openstreetmap.org/copyright",
};

export async function loadSultanKudaratRoads(psgc, signal) {
  if (psgc && !/^\d{10}$/.test(psgc)) {
    throw new Error("Invalid municipality for the roads layer.");
  }

  const response = await fetch(`/data/sultan-kudarat/roads/${psgc || "province"}.json`, { signal });
  if (!response.ok) throw new Error("Roads could not be loaded.");

  return response.json();
}
