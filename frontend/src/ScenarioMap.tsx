import { useEffect, useState } from "react";
import type { FeatureCollection } from "geojson";
import { latLngBounds } from "leaflet";
import type { LatLngTuple, PathOptions } from "leaflet";
import { CircleMarker, GeoJSON, MapContainer, Polyline, Popup, Tooltip, useMap, ZoomControl } from "react-leaflet";
import type { CaseData, Plan } from "./types";

type View = { target: "scenario" | "river" | "russia" };

const originalStyle: PathOptions = { color: "#b54b28", weight: 9, dashArray: "10 8", opacity: 0.8 };
const riverStyle: PathOptions = { color: "#007769", weight: 4, opacity: 1 };
const airStyle: PathOptions = { color: "#225ab4", weight: 4, dashArray: "5 8", opacity: 0.9 };

function mapPoint(coordinates: number[]): LatLngTuple {
  const [longitude, latitude] = coordinates;
  return [latitude, longitude];
}

function FitView({ view, data }: { view: View; data: CaseData }) {
  const map = useMap();
  useEffect(() => {
    const points = view.target === "russia"
      ? latLngBounds([40, 18], [82, 192])
      : latLngBounds(data.routes[view.target === "river" ? "river" : "air"].coordinates.map(mapPoint));
    if (view.target === "scenario") {
      points.extend(latLngBounds(data.routes.river.coordinates.map(mapPoint)));
    }
    map.fitBounds(points, { padding: [44, 44], maxZoom: 8, animate: false });
  }, [map, view, data]);
  return null;
}

interface MapProps {
  data: CaseData;
  basemap: FeatureCollection;
  plan: Plan | null;
}

export function ScenarioMap({ data, basemap, plan }: MapProps) {
  const [view, setView] = useState<View>({ target: "scenario" });
  const [showOriginal, setShowOriginal] = useState(true);
  const [showProposal, setShowProposal] = useState(true);
  const river = data.routes.river.coordinates.map(mapPoint);
  const air = data.routes.air.coordinates.map(mapPoint);
  const airTons = plan?.proposal.trips.filter((trip) => trip.route === "air")
    .reduce((sum, trip) => sum + trip.tons, 0) ?? 0;
  const riverTons = plan?.proposal.trips.filter((trip) => trip.route === "river")
    .reduce((sum, trip) => sum + trip.tons, 0) ?? 0;

  return (
    <section className="card map-card" aria-label="Карта маршрутов">
      <div className="map-header">
        <div>
          <h2>Карта маршрутов</h2>
          <p>Республика Саха (Якутия) · бассейн Яны</p>
        </div>
        <div className="map-controls" role="group" aria-label="Масштаб карты">
          <button type="button" onClick={() => setView({ target: "scenario" })}>Все маршруты</button>
          <button type="button" onClick={() => setView({ target: "river" })}>К Яне</button>
          <button type="button" onClick={() => setView({ target: "russia" })}>Вся Россия</button>
        </div>
      </div>
      <MapContainer className="route-map" center={[66, 133]} zoom={4} minZoom={2} maxZoom={11}
        zoomSnap={0.5} zoomControl={false} scrollWheelZoom={false}>
        <ZoomControl position="bottomleft" />
        <FitView view={view} data={data} />
        <GeoJSON
          data={basemap}
          attribution="Геометрия: Natural Earth"
          style={(feature) => {
            const kind = feature?.properties.kind;
            if (kind === "yakutia") {
              return { color: "#849aa0", weight: 1.1, fillColor: "#e1ece1", fillOpacity: 0.95 };
            }
            if (kind === "russia") {
              return { color: "#a7b3b0", weight: 1, fillColor: "#eef0e5", fillOpacity: 1 };
            }
            return { color: "#aebfbd", weight: 0.7, fillColor: "#e3e5dc", fillOpacity: 1 };
          }}
          interactive={false}
        />
        {showOriginal && (
          <Polyline positions={river} pathOptions={originalStyle}>
            <Popup>
              <strong>Исходный план · {data.cargo_tons} т</strong>
              <br />Нижнеянск → Усть-Куйга
              {plan && <><br />{plan.original.reason}</>}
            </Popup>
          </Polyline>
        )}
        {showProposal && riverTons > 0 && (
          <Polyline positions={river} pathOptions={riverStyle}>
            <Popup><strong>Предлагается по реке · {riverTons} т</strong><br />Нижнеянск → Усть-Куйга</Popup>
          </Polyline>
        )}
        {showProposal && airTons > 0 && (
          <Polyline positions={air} pathOptions={airStyle}>
            <Popup><strong>Предлагается авиацией · {airTons} т</strong><br />Якутск → Усть-Куйга</Popup>
          </Polyline>
        )}
        {data.locations.map((location) => (
          <CircleMarker key={location.name} center={mapPoint(location.coordinates)} radius={6}
            pathOptions={{ color: "#fff", weight: 2, fillColor: "#153345", fillOpacity: 1 }}>
            <Tooltip permanent direction="right" offset={[8, 0]} className="place-label">
              {location.name}
            </Tooltip>
            <Popup><strong>{location.name}</strong><br />{location.note}</Popup>
          </CircleMarker>
        ))}
      </MapContainer>
      <div className="map-footer">
        <div className="map-layers" role="group" aria-label="Слои карты">
          <label><input type="checkbox" checked={showOriginal}
            onChange={(event) => setShowOriginal(event.target.checked)} /> Исходный план</label>
          <label><input type="checkbox" checked={showProposal}
            onChange={(event) => setShowProposal(event.target.checked)} /> Предложение</label>
        </div>
        <div className="map-legend" aria-label="Легенда">
          <span><i className="legend-original" /> Исходное судно</span>
          <span><i className="legend-river" /> Судно по новому плану</span>
          <span><i className="legend-air" /> Авиация по новому плану</span>
        </div>
        <p>На карте показана схема перевозок; речные линии могут совпадать.</p>
      </div>
    </section>
  );
}
