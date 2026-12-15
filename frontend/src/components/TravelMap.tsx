import { useEffect, useMemo, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import type { Hobby } from "../types";

type Pinned = Hobby & { latitude: number; longitude: number };

function attr(value: string) {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function pinIcon(place: Pinned) {
  const photo = place.photo_path && /^(\/media\/|https:\/\/)/.test(place.photo_path) ? `<img src="${attr(place.photo_path)}" alt="" />` : "";
  return L.divIcon({
    className: "tmap-pin",
    html: `<span class="tmap-pin-dot" style="--pin:${attr(place.color || "#818CF8")}">${photo}</span>`,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    popupAnchor: [0, -18],
  });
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
    if (places.length > 1) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 6 });
    else if (places.length === 1) map.setView([places[0].latitude, places[0].longitude], 8);
  }, [map, bounds, places]);
  useEffect(() => {
    if (focus) map.flyTo([focus.latitude, focus.longitude], Math.max(map.getZoom(), 10), { duration: 1.2 });
  }, [map, focus]);
  return null;
}

/** Hobby pins on a real map that zooms from the whole world down to districts and towns. */
export function TravelMap({ intro, places }: { intro: string; places: Hobby[] }) {
  const pinned = places.filter((p): p is Pinned => typeof p.latitude === "number" && typeof p.longitude === "number");
  const [focus, setFocus] = useState<Pinned | null>(null);
  return (
    <div className="map-wrap">
      {intro && <p className="lede">{intro}</p>}
      <div className="tmap">
        <MapContainer
          center={[23.7, 90.4]}
          zoom={3}
          minZoom={2}
          maxZoom={17}
          scrollWheelZoom={false}
          worldCopyJump
          className="tmap-canvas"
          attributionControl
        >
          <TileLayer
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            maxZoom={19}
          />
          <WheelAfterClick />
          <Controls places={pinned} focus={focus} />
          {pinned.map((place) => (
            <Marker key={place.id} position={[place.latitude, place.longitude]} icon={pinIcon(place)} title={`${place.hobby} · ${place.place_name}`}>
              <Popup maxWidth={300} minWidth={240} className="tmap-popup">
                {place.photo_path && <img src={place.photo_path} alt={`${place.hobby} in ${place.place_name}`} />}
                <p className="where" style={{ color: place.color }}>{place.place_name}</p>
                <p className="what">{place.hobby}</p>
                {place.caption && <p className="story">{place.caption}</p>}
              </Popup>
            </Marker>
          ))}
        </MapContainer>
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
      <p className="tmap-hint">Click a pin for its story · click the map, then scroll or pinch to zoom down to towns and districts</p>
    </div>
  );
}
