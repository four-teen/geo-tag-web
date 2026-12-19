const arcgisKey = process.env.NEXT_PUBLIC_ARCGIS_BASEMAP_KEY?.trim();

export const VOTER_MAP_IMAGERY = arcgisKey ? {
  url: `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=${encodeURIComponent(arcgisKey)}`,
  maxNativeZoom: 19,
  attribution: 'Powered by <a href="https://goto.arcgisonline.com/maps/World_Imagery">Esri</a> · Vantor, Earthstar Geographics, and the GIS User Community',
} : {
  url: "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg",
  maxNativeZoom: 14,
  attribution: '<a href="https://cloudless.eox.at">EOxCloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 &amp; 2017) · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>',
};
