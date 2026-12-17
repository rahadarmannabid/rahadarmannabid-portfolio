import { useEffect, useMemo, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { GeoJSON, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { contains, loadCountries, type Country } from "../countries";
import type { Hobby } from "../types";

type Pinned = Hobby & { latitude: number; longitude: number };

function attr(value: string) {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function pinIcon(place: Pinned) {
  const photo = place.photo_path && /^(\/media\/|https:\/\/)/.test(place.photo_path) ? `<img src="${attr(place.photo_path)}" alt="" />` : "";
  return L.divIcon({
    className: "tmap-pin",
    html: `<span class="tmap-pin-dot${photo ? "" : " plain"}" style="--pin:${attr(place.color || "#818CF8")}">${photo}</span>`,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    popupAnchor: [0, -18],
  });
}

const STREET_ZOOM = 6; // from here on, street map tiles take over from the plain country shapes

/** The black map: dark land, with every country that has a pin lit up. */
function Countries({ countries, visited }: { countries: Country[]; visited: Set<Country> }) {
  const map = useMap();
  const [close, setClose] = useState(map.getZoom() >= STREET_ZOOM);
  useMapEvents({ zoomend: () => setClose(map.getZoom() >= STREET_ZOOM) });
  return (
    <GeoJSON
      data={{ type: "FeatureCollection", features: countries } as GeoJSON.FeatureCollection}
      style={(item) =>
        visited.has(item as Country)
          ? { className: "tmap-visited", color: "#fbbf24", weight: 1.2, opacity: close ? 0 : 1, fillColor: "#f59e0b", fillOpacity: close ? 0 : 0.5 }
          : { color: "#333c50", weight: 0.6, opacity: close ? 0 : 1, fillColor: "#1a202e", fillOpacity: close ? 0 : 1 }
      }
      onEachFeature={(item, layer) => {
        if (visited.has(item as Country)) layer.bindTooltip(item.properties.name, { sticky: true, className: "tmap-name" });
      }}
    />
  );
}

/** Zooming with the mouse wheel starts only after a click on the map, so scrolling the page never gets stuck in it. */
function WheelAfterClick() {
  const map = useMap();
  useEffect(() => {
    const on = () => map.scrollWheelZoom.enable();
    const off = () => map.scrollWheelZoom.disable();
    map.on("click", on);
    map.on("mouseout", off);
    return () => {
      map.off("click", on);
      map.off("mouseout", off);
    };
  }, [map]);
  return null;
}

function Controls({ places, focus }: { places: Pinned[]; focus: Pinned | null }) {
  const map = useMap();
  const bounds = useMemo(() => L.latLngBounds(places.map((p) => [p.latitude, p.longitude] as [number, number])), [places]);
  useEffect(() => {
    if (places.length > 1) map.fitBounds(bounds, { paddingTopLeft: [50, 36], paddingBottomRight: [36, 36], maxZoom: 5 });
    else if (places.length === 1) map.setView([places[0].latitude, places[0].longitude], 8);
  }, [map, bounds, places]);
  useEffect(() => {
    if (focus) map.flyTo([focus.latitude, focus.longitude], Math.max(map.getZoom(), 10), { duration: 1.2 });
  }, [map, focus]);
  return null;
}

export function hasPins(places: Hobby[]) {
  return places.some((place) => typeof place.latitude === "number" && typeof place.longitude === "number");
}

/** Hobby pins on a real map that zooms from the whole world down to districts and towns. */
export function TravelMap({ intro, places }: { intro: string; places: Hobby[] }) {
  const pinned = useMemo(
    () => places.filter((p): p is Pinned => typeof p.latitude === "number" && typeof p.longitude === "number"),
    [places],
  );
  const [countries, setCountries] = useState<Country[]>([]);
  useEffect(() => {
    let gone = false;
    loadCountries()
      .then((list) => !gone && setCountries(list))
      .catch(() => undefined); // the pins still work without the outlines
    return () => {
      gone = true;
    };
  }, []);
  const visited = useMemo(
    () => new Set(countries.filter((country) => pinned.some((p) => contains(country, p.latitude, p.longitude)))),
    [countries, pinned],
  );
  const [focus, setFocus] = useState<Pinned | null>(null);
  return (
    <div className="map-wrap">
      {intro && <p className="lede">{intro}</p>}
      <div className="tmap">
        <MapContainer
          center={[23.7, 90.4]}
          zoom={2}
          zoomSnap={0.25}
          minZoom={1}
          maxZoom={17}
          scrollWheelZoom={false}
          maxBounds={[[-75, -200], [86, 200]]}
          className="tmap-canvas"
          attributionControl
        >
          <TileLayer
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            minZoom={STREET_ZOOM}
            maxZoom={19}
          />
          {countries.length > 0 && <Countries key={pinned.map((p) => `${p.latitude},${p.longitude}`).join()} countries={countries} visited={visited} />}
          <WheelAfterClick />
          <Controls places={pinned} focus={focus} />
          {pinned.map((place) => (
            <Marker key={place.id} position={[place.latitude, place.longitude]} icon={pinIcon(place)} zIndexOffset={place.photo_path ? 0 : 1000} title={`${place.hobby} · ${place.place_name}`}>
              <Popup maxWidth={300} minWidth={240} className="tmap-popup">
                {place.photo_path && <img src={place.photo_path} alt={`${place.hobby} in ${place.place_name}`} />}
                <p className="where" style={{ color: place.color }}>{place.place_name}</p>
                <p className="what">{place.hobby}</p>
                {place.caption && <p className="story">{place.caption}</p>}
              </Popup>
            </Marker>
          ))}
        </MapContainer>
        {visited.size > 0 && (
          <p className="tmap-count">
            <strong>{visited.size}</strong> {visited.size === 1 ? "country" : "countries"}
          </p>
        )}
      </div>
      {pinned.length > 0 && (
        <div className="tmap-places" aria-label="Jump to a place on the map">
          {pinned.map((place) => (
            <button key={place.id} type="button" onClick={() => setFocus({ ...place })} style={{ borderColor: place.color }}>
              {place.city_label || place.place_name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
