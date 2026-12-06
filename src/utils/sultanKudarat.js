import boundaries from "../data/sultan-kudarat-boundaries.json";

function ringPosition(ring, latitude, longitude) {
  let inside = false;
  for (let index = 1; index < ring.length; index += 1) {
    const [startX, startY] = ring[index - 1];
    const [endX, endY] = ring[index];
    if (
      longitude >= Math.min(startX, endX) && longitude <= Math.max(startX, endX) &&
      latitude >= Math.min(startY, endY) && latitude <= Math.max(startY, endY) &&
      Math.abs((longitude - startX) * (endY - startY) - (latitude - startY) * (endX - startX)) < 1e-12
    ) {
      return "edge";
    }

    if ((startY > latitude) !== (endY > latitude)) {
      const intersection = startX + ((latitude - startY) * (endX - startX)) / (endY - startY);
      if (longitude < intersection) inside = !inside;
    }
  }
  return inside ? "inside" : "outside";
}

export function createBoundaryFilter(geometry) {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  const polygonBounds = polygons.map(([outerRing, ...holes]) => {
    let west = Infinity;
    let south = Infinity;
    let east = -Infinity;
    let north = -Infinity;
    for (const [longitude, latitude] of outerRing) {
      west = Math.min(west, longitude);
      south = Math.min(south, latitude);
      east = Math.max(east, longitude);
      north = Math.max(north, latitude);
    }
    return { outerRing, holes, west, south, east, north };
  });

  return (latitude, longitude) => {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
    return polygonBounds.some(({ outerRing, holes, west, south, east, north }) => {
      if (longitude < west || longitude > east || latitude < south || latitude > north) return false;

      const position = ringPosition(outerRing, latitude, longitude);
      return position === "edge" || (position === "inside" &&
        holes.every((hole) => ringPosition(hole, latitude, longitude) !== "inside"));
    });
  };
}

export const isInSultanKudarat = createBoundaryFilter(boundaries.province.geometry);

export function createBarangayLookup(features) {
  const barangays = features.map(({ geometry, properties }) => ({
    name: properties.name,
    contains: createBoundaryFilter(geometry),
  }));

  return (latitude, longitude) => barangays
    .filter(({ contains }) => contains(latitude, longitude))
    .map(({ name }) => name);
}

export function normalizeBarangayName(name) {
  return String(name ?? "").trim().toLowerCase()
    .replace(/^barangay\s+/, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim()
    .replace(/\bi{1,3}$/, (number) => String(number.length));
}
