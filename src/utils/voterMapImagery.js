const arcgisKey = process.env.NEXT_PUBLIC_ARCGIS_BASEMAP_KEY?.trim();

// Each source serves 256 px images. On dense displays, fit the next detail level
// into the same area without requesting tiles past the provider's native zoom.
export function imageryTileSize() {
  if (typeof window === "undefined" || window.devicePixelRatio < 1.5) return 256;
  const connection = window.navigator.connection;
  return connection?.saveData || /2g|3g/.test(connection?.effectiveType) ? 256 : 128;
}

export const VOTER_MAP_IMAGERY = arcgisKey ? {
  url: `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=${encodeURIComponent(arcgisKey)}`,
  maxNativeZoom: 19,
  attribution: 'Powered by <a href="https://goto.arcgisonline.com/maps/World_Imagery">Esri</a> · Vantor, Earthstar Geographics, and the GIS User Community',
} : {
  url: "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg",
  maxNativeZoom: 14,
  attribution: '<a href="https://cloudless.eox.at">EOxCloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 &amp; 2017) · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>',
};
