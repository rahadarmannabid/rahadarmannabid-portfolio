import type { Feature, FeatureCollection, MultiPolygon, Polygon, Position } from "geojson";

export type Country = Feature<Polygon | MultiPolygon, { name: string }>;

/** Country outlines (Natural Earth, public domain), bundled with the site. Loaded only when the map is opened. */
export async function loadCountries(): Promise<Country[]> {
  const [{ feature }, data] = await Promise.all([import("topojson-client"), import("world-atlas/countries-50m.json")]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const topology = data.default as any;
  const all = feature(topology, topology.objects.countries) as unknown as FeatureCollection<Polygon | MultiPolygon, { name: string }>;
  const countries = all.features.filter((country) => country.geometry && country.properties.name !== "Antarctica");
  for (const { geometry } of countries) {
    if (geometry.type === "Polygon") geometry.coordinates = geometry.coordinates.map(unwrap);
    else geometry.coordinates = geometry.coordinates.map((polygon) => polygon.map(unwrap));
  }
  return countries;
}

/** An outline that crosses the date line (Russia, Fiji) would draw a line across the whole map: keep it in one piece. */
function unwrap(ring: Position[]): Position[] {
  const crosses = ring.some(([x], i) => i > 0 && Math.abs(x - ring[i - 1][0]) > 180);
  return crosses ? ring.map(([x, y]) => [x < 0 ? x + 360 : x, y]) : ring;
}

function inRing(x: number, y: number, ring: Position[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Is this place in the country? */
export function contains(country: Country, latitude: number, longitude: number) {
  const { geometry } = country;
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  return polygons.some(([outer, ...holes]) => inRing(longitude, latitude, outer) && !holes.some((hole) => inRing(longitude, latitude, hole)));
}
