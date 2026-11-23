// Google Maps links for the clinic's location, from Clinic settings → Map location.
// The location is either "lat, lng" coordinates (an exact pin) or a place name Google can find.

/** The clinic's entrance on Jl. Raya Kuta, next to Kenara Homestay. */
export const DEFAULT_MAP_LOCATION = '-8.887294, 116.278546';

const COORDS = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

/** Normalises what staff type: coordinates are tidied, anything else is kept as a place name. */
export function parseMapLocation(input: string | null | undefined): { query: string; isCoordinates: boolean } {
  const text = (input ?? '').trim() || DEFAULT_MAP_LOCATION;
  const m = text.match(COORDS);
  if (m && Math.abs(Number(m[1])) <= 90 && Math.abs(Number(m[2])) <= 180) return { query: `${Number(m[1])},${Number(m[2])}`, isCoordinates: true };
  return { query: text, isCoordinates: false };
}

/** For an <iframe>: works without a Google API key. */
export function mapEmbedUrl(location: string | null | undefined): string {
  return `https://maps.google.com/maps?q=${encodeURIComponent(parseMapLocation(location).query)}&z=17&output=embed`;
}

/** Opens Google Maps (the app on phones) at the pin, ready for directions. */
export function mapLinkUrl(location: string | null | undefined): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parseMapLocation(location).query)}`;
}
