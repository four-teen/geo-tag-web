import { useEffect, useMemo, useRef, useState } from "react";
import { AimOutlined } from "@ant-design/icons";
import { Button } from "antd";
import L from "leaflet";
import "leaflet.markercluster";
import pinImage from "leaflet/dist/images/marker-icon.png";
import pinRetinaImage from "leaflet/dist/images/marker-icon-2x.png";
import boundaries from "../data/sultan-kudarat-boundaries.json";
import { createBoundaryFilter, isInSultanKudarat } from "../utils/sultanKudarat";
import { loadSultanKudaratRoads, SULTAN_KUDARAT_ROAD_SOURCE } from "../utils/sultanKudaratRoads";
import { fullName } from "../utils/voterDisplay";
import styles from "../styles/VoterMap.module.css";

const VIEW_PADDING = [24, 24];
const MARKERS_PER_FRAME = 600;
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

function voterPopup(voter, name) {
  const popup = document.createElement("div");
  popup.className = styles.popup;

  const heading = document.createElement("strong");
  heading.textContent = name;
  const barangay = document.createElement("span");
  barangay.textContent = voter.barangay_name || "Barangay unassigned";
  const coordinates = document.createElement("span");
  coordinates.className = styles.coordinates;
  coordinates.textContent = voter.latitude.toFixed(7) + ", " + voter.longitude.toFixed(7);
  popup.append(heading, barangay, coordinates);

  return popup;
}

export default function SultanKudaratVoterMap({ voters, total }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const [locality, setLocality] = useState("");
  const [showRoads, setShowRoads] = useState(false);
  const barangays = useMapLayer(loadBarangays, locality || null);
  const roads = useMapLayer(loadSultanKudaratRoads, showRoads ? locality : null);
  const barangayData = barangays?.data;
  const roadData = roads?.data;
  const selectedLocality = boundaries.localities.features.find(({ properties }) => properties.psgc === locality);
  const selectedGeometry = barangayData?.geometry ?? selectedLocality?.geometry;
  const areaName = selectedLocality?.properties.name ?? "Sultan Kudarat";

  const coordinateVoters = useMemo(() => voters.map((voter) => ({
    ...voter, latitude: Number(voter.latitude), longitude: Number(voter.longitude),
  })), [voters]);
  const provinceVoters = useMemo(() => coordinateVoters.filter(({ latitude, longitude }) =>
    isInSultanKudarat(latitude, longitude)), [coordinateVoters]);
  const visibleVoters = useMemo(() => {
    if (!selectedGeometry) return provinceVoters;
    const contains = createBoundaryFilter(selectedGeometry);
    return coordinateVoters.filter(({ latitude, longitude }) => contains(latitude, longitude));
  }, [coordinateVoters, provinceVoters, selectedGeometry]);

  useEffect(() => {
    const map = L.map(containerRef.current, {
      attributionControl: false,
      scrollWheelZoom: false,
      maxBoundsViscosity: 1,
      zoomSnap: 0.25,
      minZoom: 7,
      maxZoom: 20,
    });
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
        label.setAttribute("aria-label", count.toLocaleString() + " voter locations");
        return L.divIcon({ className: styles.cluster, html: label, iconSize: [46, 46] });
      },
    }).addTo(map);
    mapRef.current = {
      map, areaLayer, roadLayer, roadRenderer, clusterLayer, bounds: null,
    };

    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(containerRef.current);
    return () => {
      observer.disconnect();
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    const view = mapRef.current;
    view.areaLayer.clearLayers();
    const outlineStyle = { color: "#3b6667", weight: 2, fillColor: "#e3efeb", fillOpacity: 1 };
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
          style: { color: "#86a49f", weight: 1, fillColor: "#e3efeb", fillOpacity: 0.76 },
          onEachFeature({ properties }, layer) {
            layer.bindTooltip(textLabel(properties.name), { sticky: true, className: styles.placeLabel });
            layer.on("click", () => setLocality(properties.psgc));
          },
        }).addTo(view.areaLayer);
      }
    }

    view.bounds = outline.getBounds();
    fitArea(view.map, view.bounds);
    if (!labels.length) return;

    const updateLabels = () => positionBarangayLabels(view.map, labels);
    updateLabels();
    view.map.on("moveend zoomend resize", updateLabels);
    return () => view.map.off("moveend zoomend resize", updateLabels);
  }, [selectedGeometry, barangayData]);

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
    const icon = L.icon({
      iconUrl: pinImage.src,
      iconRetinaUrl: pinRetinaImage.src,
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      popupAnchor: [1, -34],
    });
    let cursor = 0;
    let frame;

    function addMarkers() {
      const batch = visibleVoters.slice(cursor, cursor + MARKERS_PER_FRAME);
      clusterLayer.addLayers(batch.map((voter) => {
        const name = fullName(voter);
        return L.marker([voter.latitude, voter.longitude], { icon, title: name, alt: name })
          .bindPopup(() => voterPopup(voter, name));
      }));
      cursor += batch.length;
      if (cursor < visibleVoters.length) frame = requestAnimationFrame(addMarkers);
    }

    addMarkers();
    return () => {
      cancelAnimationFrame(frame);
      clusterLayer.clearLayers();
    };
  }, [visibleVoters]);

  const outsideProvince = voters.length - provinceVoters.length;
  const { attribution, year, sourceUrl, license, licenseUrl } = barangayData?.source ?? boundaries.source;

  function resetView() {
    if (locality) {
      setLocality("");
      return;
    }
    const { map, bounds } = mapRef.current;
    fitArea(map, bounds);
  }

  return (
    <>
      <dl className={styles.metrics}>
        <div>
          <dt>Tagged in {areaName}</dt>
          <dd>{visibleVoters.length.toLocaleString()}</dd>
        </div>
        {!selectedLocality && (
          <>
            <div>
              <dt>Missing coordinates</dt>
              <dd>{Math.max(0, total - voters.length).toLocaleString()}</dd>
            </div>
            {outsideProvince > 0 && (
              <div>
                <dt>Outside Sultan Kudarat</dt>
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
            <select value={locality} onChange={(event) => setLocality(event.target.value)}>
              <option value="">Whole province</option>
              {boundaries.localities.features.map(({ properties }) => (
                <option key={properties.psgc} value={properties.psgc}>{properties.name}</option>
              ))}
            </select>
          </label>
          <div className={styles.viewControls}>
            <label className={styles.roadToggle}>
              <input type="checkbox" checked={showRoads} onChange={(event) => setShowRoads(event.target.checked)} />
              Show roads
            </label>
            <Button icon={<AimOutlined />} onClick={resetView}>Reset view</Button>
          </div>
        </div>

        {locality && !barangayData && (
          <div className={styles.layerStatus} role="status">
            {barangays?.error ? "Barangay boundaries are unavailable." : "Loading barangay boundaries…"}
          </div>
        )}
        {showRoads && !roadData && (
          <div className={styles.layerStatus} role="status">
            {roads?.error ? "Roads are unavailable." : "Loading roads…"}
          </div>
        )}

        <div className={styles.map} ref={containerRef} role="region" aria-label={`Map of voter locations in ${areaName}`} />

        <div className={styles.caption}>
          <span className={styles.legend}>
            <span aria-hidden="true" style={{ backgroundImage: `url("${pinImage.src}")` }} />Saved voter location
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
