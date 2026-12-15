import { PointerEvent, useRef, useState } from "react";
import type { Hobby } from "../types";
import { CloseIcon, MapPinIcon, MinusIcon, PlusIcon, ResetIcon } from "./icons";

function clamp(value: number, zoom: number) {
  const limit = (1 - 1 / zoom) * 50;
  return Math.max(-limit, Math.min(limit, value));
}

export function HobbyMap({ intro, mapImage, places }: { intro: string; mapImage: string; places: Hobby[] }) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [open, setOpen] = useState<Hobby | null>(null);
  const drag = useRef<{ x0: number; y0: number; mx: number; my: number; w: number; h: number; moved: boolean } | null>(null);
  const moved = useRef(false);

  function zoomTo(next: number) {
    const value = Math.max(1, Math.min(4, next));
    setZoom(value);
    setPan((current) => ({ x: clamp(current.x, value), y: clamp(current.y, value) }));
  }

  function onDown(event: PointerEvent<HTMLDivElement>) {
    if (zoom <= 1) return;
    const rect = event.currentTarget.getBoundingClientRect();
    drag.current = { x0: event.clientX, y0: event.clientY, mx: pan.x, my: pan.y, w: rect.width, h: rect.height, moved: false };
    moved.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onMove(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current) return;
    const dx = event.clientX - current.x0;
    const dy = event.clientY - current.y0;
    if (Math.abs(dx) + Math.abs(dy) > 4) {
      current.moved = true;
      moved.current = true;
    }
    if (!current.moved) return;
    setDragging(true);
    setPan({
      x: clamp(current.mx + (dx / (current.w * zoom)) * 100, zoom),
      y: clamp(current.my + (dy / (current.h * zoom)) * 100, zoom),
    });
  }

  function onUp() {
    drag.current = null;
    setDragging(false);
  }

  return (
    <div className="map-wrap">
      {intro && <p className="lede">{intro}</p>}
      <div className="map">
        <div
          className="map-layer"
          style={{
            transform: `scale(${zoom}) translate(${pan.x}%, ${pan.y}%)`,
            cursor: zoom > 1 ? (dragging ? "grabbing" : "grab") : "default",
            transition: dragging ? "none" : "transform 0.3s ease",
          }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerLeave={onUp}
        >
          {mapImage && <img className="map-image" src={mapImage} alt="Dotted world map" />}
          {places.map((place, index) => (
            <button
              key={place.id}
              type="button"
              className="pin"
              style={{ left: `${place.x_percent}%`, top: `${place.y_percent}%`, ["--pin" as string]: place.color, ["--pin-scale" as string]: String(1 / zoom) }}
              aria-label={`Open photo: ${place.hobby}, ${place.place_name}`}
              onClick={() => {
                if (moved.current) {
                  moved.current = false;
                  return;
                }
                setOpen(place);
              }}
            >
              <span className="pin-photo" style={{ animationDelay: `${index * 0.45}s` }}>
                <i style={{ animationDelay: `${index * 0.45}s` }} />
                {place.photo_path && <img src={place.photo_path} alt="" />}
              </span>
              <em>{place.city_label}</em>
            </button>
          ))}
        </div>
        <div className="zoom" role="group" aria-label="Map zoom">
          <button type="button" aria-label="Zoom in" onClick={() => zoomTo(zoom * 1.5)}>
            <PlusIcon />
          </button>
          <button type="button" aria-label="Zoom out" onClick={() => zoomTo(zoom / 1.5)}>
            <MinusIcon />
          </button>
          <button
            type="button"
            aria-label="Reset map"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
          >
            <ResetIcon />
          </button>
        </div>
        <p className="zoom-label">{Math.round(zoom * 10) / 10}× · drag to explore</p>
      </div>
      {open && (
        <div className="scrim">
          <button type="button" className="scrim-bg" aria-label="Close photo" onClick={() => setOpen(null)} />
          <div className="dialog" role="dialog" aria-modal="true" aria-label={open.place_name}>
            {open.photo_path && <img src={open.photo_path} alt={`${open.hobby} in ${open.place_name}`} />}
            <div className="dialog-body">
              <p className="where" style={{ color: open.color }}>
                <MapPinIcon />
                {open.place_name}
              </p>
              <h3>{open.hobby}</h3>
              <p>{open.caption}</p>
            </div>
            <button type="button" className="dialog-close" aria-label="Close" onClick={() => setOpen(null)}>
              <CloseIcon />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
