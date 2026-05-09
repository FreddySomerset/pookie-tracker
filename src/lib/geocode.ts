import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import { point } from "@turf/helpers";
import { find as findTimezones } from "geo-tz";
import type {
  Feature,
  FeatureCollection,
  MultiPolygon,
  Polygon,
} from "geojson";
import statesGeoJson from "../../data/us-states.json";

type StateFeature = Feature<Polygon | MultiPolygon, { name: string }>;

const states = (
  statesGeoJson as FeatureCollection<Polygon | MultiPolygon, { name: string }>
).features as StateFeature[];

export type Geocoded = {
  state: string | null; // e.g. "California"; null if outside the 50 US states
  country: string | null; // "United States" if in a US state; null otherwise
  tz: string; // IANA tz, e.g. "America/Los_Angeles"; falls back to "UTC"
};

/**
 * Reverse-geocode a coordinate into (state, country, tz).
 *
 * State: point-in-polygon against the bundled US states GeoJSON.
 * Country: "United States" if a state matched, else null (= "out of country"
 *          per the user's day-counting rule). We don't identify individual
 *          non-US countries — the dashboard buckets them all together.
 * Tz: IANA timezone via geo-tz (offline lookup).
 */
export function geocode(lat: number, lng: number): Geocoded {
  const pt = point([lng, lat]);

  let state: string | null = null;
  for (const feature of states) {
    if (booleanPointInPolygon(pt, feature)) {
      state = feature.properties.name;
      break;
    }
  }

  const tzs = findTimezones(lat, lng);
  const tz = tzs[0] ?? "UTC";

  return {
    state,
    country: state ? "United States" : null,
    tz,
  };
}
