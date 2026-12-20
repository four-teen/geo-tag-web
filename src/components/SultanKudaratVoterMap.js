import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AimOutlined from "@ant-design/icons/AimOutlined";
import MinusOutlined from "@ant-design/icons/MinusOutlined";
import PlusOutlined from "@ant-design/icons/PlusOutlined";
import Button from "antd/lib/button";
import L from "leaflet";
import "leaflet.markercluster";
import pinImage from "leaflet/dist/images/marker-icon.png";
import pinRetinaImage from "leaflet/dist/images/marker-icon-2x.png";
import boundaries from "../data/sultan-kudarat-boundaries.json";
import { createBoundaryFilter, createResidenceAddress, isInSultanKudarat } from "../utils/sultanKudarat";
import { coordinateValue } from "../utils/voterRegistry";
import { loadSultanKudaratRoads, SULTAN_KUDARAT_ROAD_SOURCE } from "../utils/sultanKudaratRoads";
import { fullName } from "../utils/voterDisplay";
import { HOUSEHOLDS_PATH } from "../utils/householdRoutes";
import { imageryTileSize, VOTER_MAP_IMAGERY } from "../utils/voterMapImagery";
import styles from "../styles/VoterMap.module.css";
import LocationLoader from "./LocationLoader";
import VoterMapSearch from "./VoterMapSearch";

const VIEW_PADDING = [24, 24];
const MARKERS_PER_FRAME = 600;
const HOUSEHOLD_FOCUS_ZOOM = 16;
const FOCUS_DURATION_MS = 1750;
const POPUP_OPTIONS = { minWidth: 230, maxWidth: 440, autoPanPadding: [12, 12] };
const MIN_MAP_ZOOM = 7;
const MAX_MAP_ZOOM = 20;
// Leaflet uses 256 px camera tiles and MapLibre uses 512 px camera tiles.
const TILT_ZOOM_OFFSET = 1;
const TILT_ZOOM_LIMITS = { min: MIN_MAP_ZOOM - TILT_ZOOM_OFFSET, max: MAX_MAP_ZOOM - TILT_ZOOM_OFFSET };
const SATELLITE_TIMEOUT_MS = 12000;
const BARANGAY_COLORS = [
  "#ade0ca", "#f4ce8e", "#a9c9f3", "#f1b2b1", "#c7df91", "#cfb9e8",
  "#f4b989", "#a6dcd9", "#edb8d8", "#c9cfa3", "#aebde6", "#eedc94",
];

async function loadBarangays(psgc, signal) {
  const response = await fetch("/data/sultan-kudarat/barangays/" + psgc + ".json", { signal });
  if (!response.ok) throw new Error("Barangay boundaries are unavailable.");
  return response.json();
}

function useMapLayer(load, key) {
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (key === null) return;
    const request = new AbortController();
    setResult(null);
    load(key, request.signal).then((data) => {
      if (!request.signal.aborted) setResult({ key, data });
    }).catch(() => {
      if (!request.signal.aborted) setResult({ key, error: true });
    });
    return () => request.abort();
  }, [key, load]);

  return result?.key === key ? result : null;
}

function textLabel(text) {
  const label = document.createElement("span");
  label.textContent = text;
  return label;
}

function fitArea(map, bounds) {
  map.closePopup();
  map.setMaxBounds(null);
  map.fitBounds(bounds, { padding: VIEW_PADDING, animate: false });
  map.setMaxBounds(bounds.pad(0.15));
}

function positionBarangayLabels(map, labels) {
  const viewport = map.getContainer().getBoundingClientRect();
  const placed = [];
  const padding = 3;
  for (const tooltip of labels) {
    const element = tooltip.getElement();
    if (!element) continue;
    const box = element.getBoundingClientRect();
    const inView = box.left >= viewport.left && box.right <= viewport.right &&
      box.top >= viewport.top && box.bottom <= viewport.bottom;
    const overlaps = placed.some((label) =>
      box.left < label.right + padding && box.right > label.left - padding &&
      box.top < label.bottom + padding && box.bottom > label.top - padding
    );
    const visible = inView && !overlaps;
    element.style.visibility = visible ? "visible" : "hidden";
    if (visible) placed.push(box);
  }
}

function roadStyle({ properties }) {
  const mainRoad = /^(motorway|trunk|primary|secondary)(?:_link)?$/.test(properties.highway);
  return { color: mainRoad ? "#855e3c" : "#5b6569", weight: mainRoad ? 2 : 1, opacity: 0.75 };
}

function readFlatCamera(map) {
  const { lng, lat } = map.getCenter();
  return { center: [lng, lat], zoom: map.getZoom() - TILT_ZOOM_OFFSET };
}

function residenceName(point) {
  if (point.kind !== "household") return fullName(point);
  const head = point.members.find((member) => member.is_head);
  return head ? `${fullName(head)} household` : `Household #${point.household_id}`;
}

function residencePopup(point, getAddress, selectedVoter) {
  const popup = document.createElement("div");
  popup.className = styles.popup;
  const heading = document.createElement("strong");
  heading.className = styles.popupHeading;
  heading.textContent = residenceName(point);
  popup.append(heading);

  if (point.kind !== "household") {
    const address = textLabel(getAddress(point, point));
    address.className = styles.popupAddress;
    popup.append(address, textLabel("Earlier voter location · no household assigned"));
    return popup;
  }

  const count = point.members.length;
  const summary = document.createElement("div");
  summary.className = styles.popupSummary;
  summary.append(textLabel(`${count} ${count === 1 ? "voter" : "voters"}`), textLabel("Members and registered locations"));
  const list = document.createElement("ul");
  list.className = styles.popupMembers;
  list.setAttribute("aria-label", "Household members and registered addresses");
  for (const member of point.members) {
    const item = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = fullName(member);
    const address = textLabel(getAddress(member, point));
    address.className = styles.popupAddress;
    item.append(name, address);
    if (selectedVoter && Number(member.recipient_id) === Number(selectedVoter.recipient_id)) {
      item.setAttribute("aria-current", "true");
      requestAnimationFrame(() => {
        if (list.isConnected) list.scrollTop = item.offsetTop - (list.clientHeight - item.offsetHeight) / 2;
      });
    }
    list.append(item);
  }

  const link = document.createElement("a");
  link.href = `${HOUSEHOLDS_PATH}/?household=${point.household_id}`;
  link.className = styles.popupLink;
  link.textContent = "Open household";
  popup.append(summary, list, link);
  return popup;
}

export default function SultanKudaratVoterMap({ locations, counts, barangaysByLocality }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const tiltMapRef = useRef(null);
  const [locality, setLocality] = useState("");
  const [focus, setFocus] = useState(null);
  const [showRoads, setShowRoads] = useState(false);
  const [zoom, setZoom] = useState(null);
  const [mapMode, setMapMode] = useState("map");
  const [imageryStatus, setImageryStatus] = useState("loading");
  const [imageryAttempt, setImageryAttempt] = useState(0);
  const [tiltCamera, setTiltCamera] = useState(null);
  const [TiltRenderer, setTiltRenderer] = useState(null);
  const [tiltReady, setTiltReady] = useState(false);
  const [tiltError, setTiltError] = useState(false);
  const [tiltZoom, setTiltZoom] = useState(null);
  const tiltRequested = tiltCamera !== null;
  const currentZoom = tiltReady ? tiltZoom + TILT_ZOOM_OFFSET : zoom;
  const satelliteVisible = mapMode === "satellite" && imageryStatus === "ready";
  const barangays = useMapLayer(loadBarangays, locality || null);
  const roads = useMapLayer(loadSultanKudaratRoads, showRoads ? locality : null);
  const barangayData = barangays?.data;
  const roadData = roads?.data;
  const selectedLocality = boundaries.localities.features.find(({ properties }) => properties.psgc === locality);
  const selectedGeometry = barangayData?.geometry ?? selectedLocality?.geometry;
  const areaName = selectedLocality?.properties.name ?? "Sultan Kudarat";
  const getAddress = useMemo(() => createResidenceAddress(barangaysByLocality), [barangaysByLocality]);
  const renderPopup = useCallback((point, voter) => (
    residencePopup(point, getAddress, voter)
  ), [getAddress]);
  const tiltAreas = useMemo(() => {
    if (!tiltRequested) return [];
    const features = barangayData?.features ?? (selectedGeometry ? [] : boundaries.localities.features);
    return features.map((feature) => ({
      ...feature,
      properties: {
        ...feature.properties,
        color: BARANGAY_COLORS[feature.properties.colorIndex % BARANGAY_COLORS.length] ?? "#e3efeb",
        outline: false,
        locality: selectedGeometry ? "" : feature.properties.psgc,
      },
    }));
  }, [tiltRequested, barangayData, selectedGeometry]);
  const showTilt = useCallback(() => setTiltReady(true), []);
  const fallbackFromTilt = useCallback(() => {
    setTiltCamera(null);
    setTiltReady(false);
    setTiltError(true);
  }, []);
  const updateTiltCamera = useCallback((map) => {
    setTiltCamera((camera) => camera ? readFlatCamera(map) : null);
  }, []);

  const coordinateLocations = useMemo(() => locations.map((point) => ({
    ...point, latitude: coordinateValue(point.latitude), longitude: coordinateValue(point.longitude),
  })).filter(({ latitude, longitude }) => latitude !== null && Math.abs(latitude) <= 90 &&
    longitude !== null && Math.abs(longitude) <= 180 && (latitude !== 0 || longitude !== 0)), [locations]);
  const provinceLocations = useMemo(() => coordinateLocations.filter(({ latitude, longitude }) =>
    isInSultanKudarat(latitude, longitude)), [coordinateLocations]);
  const householdPins = useMemo(() => {
    const pins = new Map();
    for (const point of coordinateLocations) {
      if (point.kind !== "household") continue;
      for (const { recipient_id } of point.members) pins.set(Number(recipient_id), point);
    }
    return pins;
  }, [coordinateLocations]);
  const visibleLocations = useMemo(() => {
    if (!selectedGeometry) return provinceLocations;
    const contains = createBoundaryFilter(selectedGeometry);
    return coordinateLocations.filter(({ latitude, longitude }) => contains(latitude, longitude));
  }, [coordinateLocations, provinceLocations, selectedGeometry]);
  const outsideFocus = !locality && focus && !isInSultanKudarat(focus.point.latitude, focus.point.longitude)
    ? focus.point : null;
  const markerLocations = useMemo(() => outsideFocus ? [...visibleLocations, outsideFocus] : visibleLocations,
    [outsideFocus, visibleLocations]);
  const visibleHouseholds = visibleLocations.filter(({ kind }) => kind === "household").length;
  const visibleVoterCount = visibleLocations.reduce((sum, point) => sum + (point.members?.length ?? 1), 0);

  useEffect(() => {
    const map = L.map(containerRef.current, {
      attributionControl: false,
      zoomControl: false,
      scrollWheelZoom: false,
      maxBoundsViscosity: 1,
      zoomSnap: 0.25,
      minZoom: MIN_MAP_ZOOM,
      maxZoom: MAX_MAP_ZOOM,
    });
    const updateZoom = () => setZoom(map.getZoom());
    map.on("zoomend", updateZoom);
    map.createPane("voterRoads").style.zIndex = "410";
    const labelPane = map.createPane("barangayLabels");
    labelPane.style.zIndex = "450";
    labelPane.style.pointerEvents = "none";
    const areaLayer = L.layerGroup().addTo(map);
    const roadLayer = L.layerGroup().addTo(map);
    const roadRenderer = L.canvas({ pane: "voterRoads" });
    L.control.scale({ imperial: false }).addTo(map);

    const clusterLayer = L.markerClusterGroup({
      maxClusterRadius: 48,
      showCoverageOnHover: false,
      iconCreateFunction(cluster) {
        const count = cluster.getChildCount();
        const label = document.createElement("span");
        label.textContent = count.toLocaleString();
        label.setAttribute("aria-label", count.toLocaleString() + " residence pins");
        return L.divIcon({ className: styles.cluster, html: label, iconSize: [46, 46] });
      },
    }).addTo(map);
    mapRef.current = {
      map, areaLayer, roadLayer, roadRenderer, clusterLayer, bounds: null,
    };

    const observer = typeof ResizeObserver === "function"
      ? new ResizeObserver(() => map.invalidateSize({ pan: false }))
      : null;
    observer?.observe(containerRef.current);
    return () => {
      observer?.disconnect();
      map.off("zoomend", updateZoom);
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    if (!tiltRequested || TiltRenderer) return;
    let active = true;
    import(/* webpackChunkName: "voter-map-tilt" */ "./TiltedVoterMap")
      .then(({ default: Renderer }) => { if (active) setTiltRenderer(() => Renderer); })
      .catch(() => { if (active) fallbackFromTilt(); });
    return () => { active = false; };
  }, [tiltRequested, TiltRenderer, fallbackFromTilt]);

  useEffect(() => {
    if (mapMode !== "satellite" || tiltReady) return;
    setImageryStatus("loading");
    const { map } = mapRef.current;
    const tileSize = imageryTileSize();
    const zoomOffset = tileSize === 128 ? 1 : 0;
    const tileLayer = L.tileLayer(VOTER_MAP_IMAGERY.url, {
      tileSize,
      zoomOffset,
      maxZoom: map.getMaxZoom(),
      maxNativeZoom: VOTER_MAP_IMAGERY.maxNativeZoom - zoomOffset,
      noWrap: true,
      updateWhenIdle: true,
      keepBuffer: 1,
      attribution: VOTER_MAP_IMAGERY.attribution,
    });
    let hasImagery = false;
    function showUnavailable() {
      if (!hasImagery) setImageryStatus("unavailable");
    }
    const timer = setTimeout(showUnavailable, SATELLITE_TIMEOUT_MS);
    tileLayer.once("tileload", () => {
      hasImagery = true;
      clearTimeout(timer);
      setImageryStatus("ready");
    });
    tileLayer.once("load", () => {
      clearTimeout(timer);
      showUnavailable();
    });

    const attribution = L.control.attribution({ prefix: false }).addTo(map);
    tileLayer.addTo(map);
    return () => {
      clearTimeout(timer);
      tileLayer.remove().off();
      attribution.remove();
    };
  }, [mapMode, imageryAttempt, tiltReady]);

  useEffect(() => {
    const view = mapRef.current;
    view.areaLayer.clearLayers();
    const outlineStyle = { color: "#3b6667", weight: 2, fillColor: "#e3efeb", fillOpacity: 1, className: styles.areaOutline };
    const labels = [];

    const outline = L.geoJSON(selectedGeometry ?? boundaries.province, {
      interactive: false,
      style: selectedGeometry && barangayData ? { ...outlineStyle, fill: false } : outlineStyle,
    });

    if (barangayData) {
      L.geoJSON(barangayData, {
        style: ({ properties }) => ({
          color: "#527073",
          weight: 1,
          fillColor: BARANGAY_COLORS[properties.colorIndex % BARANGAY_COLORS.length],
          fillOpacity: 0.9,
          className: styles.areaBoundary,
        }),
        onEachFeature({ properties }, layer) {
          const [longitude, latitude] = properties.label;
          const label = L.tooltip({
            pane: "barangayLabels",
            direction: "center",
            permanent: true,
            className: styles.barangayLabel,
          }).setLatLng([latitude, longitude]).setContent(textLabel(properties.name)).addTo(view.areaLayer);
          labels.push(label);
          layer.bindTooltip(textLabel(properties.name), { sticky: true, className: styles.placeLabel });
        },
      }).addTo(view.areaLayer);
      outline.addTo(view.areaLayer);
    } else {
      outline.addTo(view.areaLayer);
      if (!selectedGeometry) {
        L.geoJSON(boundaries.localities, {
          style: { color: "#86a49f", weight: 1, fillColor: "#e3efeb", fillOpacity: 0.76, className: styles.areaBoundary },
          onEachFeature({ properties }, layer) {
            layer.bindTooltip(textLabel(properties.name), { sticky: true, className: styles.placeLabel });
            layer.on("click", () => { setFocus(null); setLocality(properties.psgc); });
          },
        }).addTo(view.areaLayer);
      }
    }

    view.bounds = outline.getBounds();
    fitArea(view.map, view.bounds);
    updateTiltCamera(view.map);
    if (!labels.length) return;

    const updateLabels = () => positionBarangayLabels(view.map, labels);
    updateLabels();
    view.map.on("moveend zoomend resize", updateLabels);
    return () => view.map.off("moveend zoomend resize", updateLabels);
  }, [selectedGeometry, barangayData, updateTiltCamera]);

  useEffect(() => {
    const { roadLayer, roadRenderer } = mapRef.current;
    if (!roadData) return;
    L.geoJSON(roadData, {
      renderer: roadRenderer,
      interactive: false,
      style: roadStyle,
    }).addTo(roadLayer);
    return () => roadLayer.clearLayers();
  }, [roadData]);

  useEffect(() => {
    const { clusterLayer } = mapRef.current;
    const iconOptions = {
      iconUrl: pinImage.src,
      iconRetinaUrl: pinRetinaImage.src,
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      popupAnchor: [1, -34],
    };
    const householdIcon = L.icon({ ...iconOptions, className: styles.householdPin });
    const legacyIcon = L.icon({ ...iconOptions, className: styles.legacyPin });
    let cursor = 0;
    let frame;

    function addMarkers() {
      const batch = markerLocations.slice(cursor, cursor + MARKERS_PER_FRAME);
      clusterLayer.addLayers(batch.map((point) => {
        const household = point.kind === "household";
        const name = residenceName(point);
        const registeredPuroks = new Set((point.members || [point]).map((member) => member.purok_name));
        const purok = registeredPuroks.size === 1 ? registeredPuroks.values().next().value : null;
        const alt = purok ? `${name} · Registered ${purok}` : name;
        const marker = L.marker([point.latitude, point.longitude], { icon: household ? householdIcon : legacyIcon, alt })
          .bindPopup(() => renderPopup(point), POPUP_OPTIONS);
        if (purok) {
          marker.bindTooltip(() => textLabel(`Registered ${purok}`), {
            className: styles.placeLabel, direction: "top", offset: [0, -36],
          });
        }
        return marker;
      }));
      cursor += batch.length;
      if (cursor < markerLocations.length) frame = requestAnimationFrame(addMarkers);
    }

    addMarkers();
    return () => {
      cancelAnimationFrame(frame);
      clusterLayer.clearLayers();
    };
  }, [markerLocations, renderPopup]);

  useEffect(() => {
    if (!focus) return;
    const { map, bounds } = mapRef.current;
    const { point, voter } = focus;
    const target = L.latLng(point.latitude, point.longitude);
    const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : FOCUS_DURATION_MS;
    map.getContainer().parentElement.scrollIntoView({ block: "nearest", behavior: duration ? "smooth" : "instant" });
    if (outsideFocus) map.setMaxBounds(null);
    else if (!map.options.maxBounds) map.setMaxBounds(bounds.pad(0.15));

    if (tiltRequested) {
      const zoom = tiltMapRef.current?.getZoom();
      setTiltCamera((camera) => camera && ({
        center: [point.longitude, point.latitude],
        zoom: Math.max(zoom ?? camera.zoom, HOUSEHOLD_FOCUS_ZOOM - TILT_ZOOM_OFFSET),
        focus, duration,
      }));
      return;
    }

    const zoom = Math.max(map.getZoom(), HOUSEHOLD_FOCUS_ZOOM);
    // Reserve space above the actual pin for the household list.
    const center = map.unproject(map.project(target, zoom).subtract([0, map.getSize().y * 0.32]), zoom);
    map.closePopup();
    let popup;
    let flying = false;
    function showPin() {
      flying = false;
      if (!map.getCenter().equals(center, 0.00001)) return;
      // A separate pin stays at the recorded point even for coincident or clustered households.
      const marker = L.marker(target, {
        icon: L.divIcon({ className: styles.focusPin, iconSize: [30, 42], iconAnchor: [15, 42] }),
        interactive: false, keyboard: false, zIndexOffset: 1000,
      }).addTo(map);
      popup = L.popup({ ...POPUP_OPTIONS, offset: [0, -40] })
        .setLatLng(target).setContent(renderPopup(point, voter))
        .once("remove", () => marker.remove()).openOn(map);
      map.getContainer().focus({ preventScroll: true });
    }

    if (!duration || (map.getZoom() === zoom && map.getCenter().equals(center, 0.00001))) {
      map.setView(center, zoom, { animate: false });
      showPin();
    } else {
      flying = true;
      map.once("moveend", showPin);
      map.flyTo(center, zoom, { duration: duration / 1000 });
    }
    return () => {
      map.off("moveend", showPin);
      if (flying && mapRef.current) map.stop();
      popup?.remove();
    };
  }, [focus, outsideFocus, selectedGeometry, tiltRequested, renderPopup]);

  const outsideProvince = coordinateLocations.length - provinceLocations.length;
  const { attribution, year, sourceUrl, license, licenseUrl } = barangayData?.source ?? boundaries.source;

  function locateHousehold(selection) {
    if (locality && !visibleLocations.includes(selection.point)) setLocality("");
    setFocus(selection);
  }

  function selectLocality(psgc) {
    setFocus(null);
    setLocality(psgc);
  }

  function resetView() {
    setFocus(null);
    if (locality) {
      setLocality("");
      return;
    }
    const { map, bounds } = mapRef.current;
    fitArea(map, bounds);
    updateTiltCamera(map);
  }

  function stopTilt() {
    setFocus(null);
    const tilted = tiltMapRef.current;
    if (tiltReady && tilted) {
      const { lng, lat } = tilted.getCenter();
      const flat = mapRef.current.map;
      flat.setView([lat, lng], tilted.getZoom() + TILT_ZOOM_OFFSET, { animate: false });
      setZoom(flat.getZoom());
    }
    setTiltCamera(null);
    setTiltReady(false);
  }

  function toggleTilt() {
    if (tiltRequested) {
      stopTilt();
      return;
    }
    setTiltError(false);
    setFocus(null);
    setTiltCamera(readFlatCamera(mapRef.current.map));
  }

  function zoomMap(amount) {
    const activeMap = tiltReady ? tiltMapRef.current : mapRef.current?.map;
    if (activeMap) activeMap.setZoom(activeMap.getZoom() + amount);
  }

  function selectMapMode(mode) {
    if (mode === mapMode) return;
    if (tiltRequested) stopTilt();
    setTiltError(false);
    setImageryStatus("loading");
    setMapMode(mode);
  }

  return (
    <>
      <dl className={styles.metrics}>
        <div>
          <dt>Household pins in {areaName}</dt>
          <dd>{visibleHouseholds.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Voters represented</dt>
          <dd>{visibleVoterCount.toLocaleString()}</dd>
        </div>
        {!selectedLocality && (
          <>
            <div>
              <dt>Voters without a residence pin</dt>
              <dd>{Math.max(0, counts.total - counts.voters_with_location).toLocaleString()}</dd>
            </div>
            {outsideProvince > 0 && (
              <div>
                <dt>Pins outside Sultan Kudarat</dt>
                <dd>{outsideProvince.toLocaleString()}</dd>
              </div>
            )}
          </>
        )}
      </dl>

      <section className={styles.panel} aria-label="Voter locations">
        <div className={styles.toolbar}>
          <label className={styles.locality}>
            <span>Municipality or city</span>
            <select value={locality} onChange={(event) => selectLocality(event.target.value)}>
              <option value="">Whole province</option>
              {boundaries.localities.features.map(({ properties }) => (
                <option key={properties.psgc} value={properties.psgc}>{properties.name}</option>
              ))}
            </select>
          </label>
          <div className={styles.viewControls}>
            <div className={styles.zoomControls} role="group" aria-label="Map zoom">
              <Button icon={<MinusOutlined />} aria-label="Zoom out" disabled={currentZoom === null || currentZoom <= MIN_MAP_ZOOM}
                onClick={() => zoomMap(-1)} />
              <Button icon={<PlusOutlined />} aria-label="Zoom in" disabled={currentZoom === null || currentZoom >= MAX_MAP_ZOOM}
                onClick={() => zoomMap(1)} />
            </div>
            <div className={styles.basemapSwitch} role="group" aria-label="Map background">
              <button type="button" aria-pressed={mapMode === "map"} onClick={() => selectMapMode("map")}>Map</button>
              <button type="button" aria-pressed={mapMode === "satellite"} onClick={() => selectMapMode("satellite")}>Satellite</button>
            </div>
            {mapMode === "satellite" && (
              <Button className={styles.tiltButton} aria-pressed={tiltRequested} onClick={toggleTilt}>Tilt</Button>
            )}
            <label className={styles.roadToggle}>
              <input type="checkbox" checked={showRoads} onChange={(event) => setShowRoads(event.target.checked)} />
              Show roads
            </label>
            <Button icon={<AimOutlined />} onClick={resetView}>Reset view</Button>
            <VoterMapSearch householdPins={householdPins} onLocate={locateHousehold} />
          </div>
        </div>

        {tiltRequested && !tiltReady && (
          <div className={styles.layerStatus} role="status">Loading tilted satellite view…</div>
        )}
        {tiltError && (
          <div className={styles.layerStatus} role="status">Tilt is unavailable on this device or connection. Showing the regular satellite view.</div>
        )}
        {mapMode === "satellite" && !tiltRequested && imageryStatus === "loading" && (
          <div className={styles.layerStatus} role="status">Loading satellite imagery…</div>
        )}
        {mapMode === "satellite" && !tiltRequested && imageryStatus === "unavailable" && (
          <div className={`${styles.layerStatus} ${styles.imageryFeedback}`}>
            <span role="status">Satellite imagery is unavailable. Showing the standard map.</span>
            <Button size="small" onClick={() => {
              setImageryStatus("loading");
              setImageryAttempt((attempt) => attempt + 1);
            }}>Retry satellite</Button>
          </div>
        )}
        {locality && !barangayData && (
          barangays?.error ? <div className={styles.layerStatus} role="status">Barangay boundaries are unavailable.</div>
            : <LocationLoader inline label="Loading barangay boundaries" />
        )}
        {showRoads && !roadData && (
          roads?.error ? <div className={styles.layerStatus} role="status">Roads are unavailable.</div>
            : <LocationLoader inline label="Loading roads" />
        )}
        {!selectedLocality && counts.voters_with_location === 0 && (
          <div className={styles.layerStatus} role="status">
            No residence pins yet. Open <a href={HOUSEHOLDS_PATH + "/"}>Households</a> to view or record a residence location.
          </div>
        )}

        <div className={[
          styles.mapViewport, satelliteVisible && styles.satelliteMap, tiltReady && styles.tiltViewport,
          currentZoom >= 14 && styles.closeView,
        ].filter(Boolean).join(" ")}>
          <div className={styles.map} ref={containerRef} role="region" aria-hidden={tiltReady}
            aria-label={`Map of voter locations in ${areaName}`} />
          {tiltRequested && TiltRenderer && (
            <TiltRenderer camera={tiltCamera} zoomLimits={TILT_ZOOM_LIMITS} mapRef={tiltMapRef}
              visible={tiltReady} areaOutline={selectedGeometry ?? boundaries.province.geometry} areaFeatures={tiltAreas}
              roadData={roadData} locations={markerLocations} areaName={areaName} onZoom={setTiltZoom}
              onReady={showTilt} onUnavailable={fallbackFromTilt} onSelectLocality={selectLocality}
              renderPopup={renderPopup} />
          )}
        </div>

        <div className={styles.caption}>
          {(satelliteVisible || tiltReady) && currentZoom > VOTER_MAP_IMAGERY.maxNativeZoom && (
            <span>Maximum satellite detail reached. Further zoom enlarges the same image.</span>
          )}
          <span className={styles.legend}>
            <span aria-hidden="true" style={{ backgroundImage: `url("${pinImage.src}")` }} />Household residence
          </span>
          <span className={styles.legend}>
            <span aria-hidden="true" className={styles.legacyPin} style={{ backgroundImage: `url("${pinImage.src}")` }} />Earlier voter location
          </span>
          <span>
            <a href={sourceUrl}>{attribution}</a>{year && ` · ${year} boundaries`} · <a href={licenseUrl}>{license}</a>
            {roadData && (
              <> · <a href={SULTAN_KUDARAT_ROAD_SOURCE.attributionUrl}>{SULTAN_KUDARAT_ROAD_SOURCE.attribution}</a></>
            )}
          </span>
        </div>
      </section>
    </>
  );
}
