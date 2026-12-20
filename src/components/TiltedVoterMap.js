import { useEffect, useRef, useState } from "react";
import { Map as MapLibreMap, Marker, Popup } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import pinImage from "leaflet/dist/images/marker-icon-2x.png";
import { imageryTileSize, VOTER_MAP_IMAGERY } from "../utils/voterMapImagery";
import styles from "../styles/VoterMap.module.css";

const TILT_PITCH = 50;
const READY_TIMEOUT = 15000;
const featureCollection = (features) => ({ type: "FeatureCollection", features });
const empty = featureCollection([]);
const pointFeature = (coordinates, properties) => ({
  type: "Feature", geometry: { type: "Point", coordinates }, properties,
});

const style = {
  version: 8,
  sources: {
    imagery: {
      type: "raster",
      tiles: [VOTER_MAP_IMAGERY.url],
      tileSize: imageryTileSize(),
      maxzoom: VOTER_MAP_IMAGERY.maxNativeZoom,
      attribution: VOTER_MAP_IMAGERY.attribution,
    },
    areas: { type: "geojson", data: empty },
    labels: { type: "geojson", data: empty },
    roads: { type: "geojson", data: empty },
    residences: { type: "geojson", data: empty, cluster: true, clusterRadius: 48, clusterMaxZoom: 14 },
  },
  layers: [
    { id: "background", type: "background", paint: { "background-color": "#283d40" } },
    { id: "imagery", type: "raster", source: "imagery", paint: {
      "raster-contrast": ["interpolate", ["linear"], ["zoom"], 11, 0, 14, 0.09],
    } },
    {
      id: "areas", type: "fill", source: "areas",
      paint: {
        "fill-color": ["get", "color"],
        "fill-opacity": ["interpolate", ["linear"], ["zoom"], 11, ["case", ["get", "outline"], 0, 0.12], 13, 0],
      },
    },
    {
      id: "boundary-halo", type: "line", source: "areas",
      paint: { "line-color": "#142c32", "line-opacity": 0.75, "line-width": 3.5 },
    },
    {
      id: "boundaries", type: "line", source: "areas",
      paint: { "line-color": "#f7fbff", "line-width": ["case", ["get", "outline"], 2, 1.3] },
    },
    { id: "roads", type: "line", source: "roads", paint: { "line-color": "#f7d7a1", "line-opacity": 0.8, "line-width": 1.3 } },
    {
      id: "area-labels", type: "symbol", source: "labels",
      layout: {
        "text-field": ["get", "name"], "text-font": ["Arial Bold", "sans-serif"], "text-size": 13,
        "text-pitch-alignment": "viewport", "text-rotation-alignment": "viewport",
        "text-anchor": "top", "text-offset": [0, 0.4],
      },
      paint: { "text-color": "#fff", "text-halo-color": "#13283a", "text-halo-width": 2 },
    },
    {
      id: "residence-clusters", type: "circle", source: "residences", filter: ["has", "point_count"],
      paint: {
        "circle-color": "#136f63", "circle-radius": 19, "circle-stroke-color": "#fff", "circle-stroke-width": 2,
        "circle-pitch-alignment": "viewport", "circle-pitch-scale": "viewport",
      },
    },
    {
      id: "cluster-counts", type: "symbol", source: "residences", filter: ["has", "point_count"],
      layout: {
        "text-field": ["to-string", ["get", "point_count_abbreviated"]], "text-font": ["Arial Bold", "sans-serif"],
        "text-size": 13, "text-allow-overlap": true,
      },
      paint: { "text-color": "#fff" },
    },
    {
      id: "residence-pins", type: "symbol", source: "residences", filter: ["!", ["has", "point_count"]],
      layout: {
        "icon-image": ["get", "icon"], "icon-anchor": "bottom", "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-pitch-alignment": "viewport", "icon-rotation-alignment": "viewport",
      },
    },
  ],
};

function popupOffset(map) {
  return [0, Math.round(map.getContainer().clientHeight * 0.32)];
}

function showResidence(map, popup, point, renderPopup) {
  const center = [point.longitude, point.latitude];
  map.easeTo({ center, offset: popupOffset(map), duration: 350 });
  popup.setLngLat(center).setDOMContent(renderPopup(point)).addTo(map);
}

function addResidenceImages(map, image) {
  map.addImage("household", image, { pixelRatio: 2 });

  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d");
  context.filter = "grayscale(1)";
  context.drawImage(image, 0, 0);
  map.addImage("earlier", context.getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: 2 });
}

export default function TiltedVoterMap({
  camera, zoomLimits, mapRef, visible, areaOutline, areaFeatures, roadData, locations,
  onReady, onUnavailable, onZoom, onSelectLocality, renderPopup, areaName,
}) {
  const container = useRef(null);
  const popupRef = useRef(null);
  const initialCamera = useRef(camera);
  const latest = useRef({ locations, onSelectLocality, renderPopup });
  const [styleLoaded, setStyleLoaded] = useState(false);

  useEffect(() => {
    latest.current = { locations, onSelectLocality, renderPopup };
  }, [locations, onSelectLocality, renderPopup]);

  useEffect(() => {
    let map;
    try {
      map = new MapLibreMap({
        container: container.current,
        style,
        center: initialCamera.current.center,
        zoom: initialCamera.current.zoom,
        minZoom: zoomLimits.min,
        maxZoom: zoomLimits.max,
        pitch: TILT_PITCH,
        maxPitch: 60,
        renderWorldCopies: false,
        scrollZoom: false,
        attributionControl: { compact: false },
      });
    } catch {
      onUnavailable();
      return;
    }

    mapRef.current = map;
    const popup = new Popup({
      anchor: "bottom", offset: [0, -42], maxWidth: "none", closeOnClick: false, focusAfterOpen: false,
    });
    popupRef.current = popup;
    let disposed = false;
    let imageryLoaded = false;
    let pinsLoaded = false;
    let announced = false;
    const timeout = setTimeout(onUnavailable, READY_TIMEOUT);
    const announceReady = () => {
      if (disposed || announced || !imageryLoaded || !pinsLoaded) return;
      announced = true;
      clearTimeout(timeout);
      onZoom(map.getZoom());
      onReady();
    };

    map.on("sourcedata", ({ sourceId, tile }) => {
      if (sourceId === "imagery" && tile?.state === "loaded") {
        imageryLoaded = true;
        announceReady();
      }
    });
    map.once("load", async () => {
      try {
        const { data } = await map.loadImage(pinImage.src);
        if (disposed) return;
        addResidenceImages(map, data);
        setStyleLoaded(true);
        pinsLoaded = true;
        announceReady();
      } catch {
        if (!disposed) onUnavailable();
      }
    });
    map.on("webglcontextlost", () => { if (!disposed) onUnavailable(); });
    map.on("zoomend", () => onZoom(map.getZoom()));
    map.on("click", ({ point }) => {
      const features = map.queryRenderedFeatures(point, { layers: ["residence-pins", "residence-clusters", "areas"] });
      const [feature] = features;
      const current = latest.current;
      if (feature?.layer.id === "residence-pins") {
        const residence = current.locations[feature.properties.index];
        if (residence) showResidence(map, popup, residence, current.renderPopup);
        return;
      }

      popup.remove();
      if (feature?.layer.id === "residence-clusters") {
        map.getSource("residences").getClusterExpansionZoom(feature.properties.cluster_id).then((zoom) => {
          if (!disposed) map.easeTo({ center: feature.geometry.coordinates, zoom });
        }).catch(() => {});
      } else if (feature?.properties.locality) {
        current.onSelectLocality(feature.properties.locality);
      }
    });

    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => map.resize()) : null;
    observer?.observe(container.current);
    return () => {
      disposed = true;
      clearTimeout(timeout);
      observer?.disconnect();
      popup.remove();
      mapRef.current = null;
      popupRef.current = null;
      map.remove();
    };
  }, [mapRef, onReady, onUnavailable, onZoom, zoomLimits]);

  useEffect(() => {
    if (!styleLoaded) return;
    const map = mapRef.current;
    map.getSource("areas").setData(featureCollection([
      { type: "Feature", geometry: areaOutline, properties: { outline: true, color: "#e3efeb" } },
      ...areaFeatures,
    ]));
    map.getSource("labels").setData(featureCollection(areaFeatures.flatMap(({ properties }) =>
      properties.label ? [pointFeature(properties.label, { name: properties.name })] : []
    )));
  }, [styleLoaded, mapRef, areaOutline, areaFeatures]);

  useEffect(() => {
    if (styleLoaded) mapRef.current.getSource("roads").setData(roadData ?? empty);
  }, [styleLoaded, mapRef, roadData]);

  useEffect(() => {
    if (!styleLoaded) return;
    mapRef.current.getSource("residences").setData(featureCollection(locations.map((point, index) =>
      pointFeature([point.longitude, point.latitude], { index, icon: point.kind === "household" ? "household" : "earlier" })
    )));
  }, [styleLoaded, mapRef, locations]);

  useEffect(() => {
    if (!styleLoaded) return;
    const map = mapRef.current;
    const popup = popupRef.current;
    const { center, zoom, focus, duration } = camera;
    popup.remove();
    if (!focus) {
      map.jumpTo({ center, zoom });
      return;
    }

    const offset = popupOffset(map);
    const atTarget = () => {
      const { x, y } = map.project(center);
      const { clientWidth, clientHeight } = map.getContainer();
      return Math.abs(x - clientWidth / 2) < 2 && Math.abs(y - clientHeight / 2 - offset[1]) < 2;
    };
    function showPin() {
      if (!atTarget()) return;
      const element = document.createElement("div");
      element.className = styles.focusPin;
      element.setAttribute("aria-hidden", "true");
      const marker = new Marker({ element, anchor: "bottom" }).setLngLat(center).addTo(map);
      popup.setLngLat(center).setDOMContent(latest.current.renderPopup(focus.point, focus.voter)).addTo(map);
      popup.once("close", () => marker.remove());
    }

    map.stop();
    if (!duration || (map.getZoom() === zoom && atTarget())) {
      map.easeTo({ center, zoom, offset, duration: 0 });
      showPin();
    } else {
      map.once("moveend", showPin);
      map.flyTo({ center, zoom, offset, duration });
    }
    return () => {
      map.off("moveend", showPin);
      if (mapRef.current) map.stop();
    };
  }, [styleLoaded, mapRef, camera]);

  return (
    <div ref={container} role="region" aria-label={`Tilted satellite map of voter locations in ${areaName}`}
      aria-hidden={!visible} className={styles.tiltedMap} />
  );
}
