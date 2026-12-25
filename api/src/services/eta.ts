const EARTH_RADIUS_KM = 6371;
const MINUTES_PER_KM = 3; // about 20 km/h, typical city traffic

type Point = { lat: number; lng: number };

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

// Haversine formula: straight-line distance between two points on the globe.
export function distanceKm(from: Point, to: Point) {
  const latDiff = toRadians(to.lat - from.lat);
  const lngDiff = toRadians(to.lng - from.lng);
  const a =
    Math.sin(latDiff / 2) ** 2 +
    Math.cos(toRadians(from.lat)) * Math.cos(toRadians(to.lat)) * Math.sin(lngDiff / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

export function etaMinutes(prepMinutes: number, user: Point, restaurant: Point) {
  return Math.ceil(prepMinutes + distanceKm(user, restaurant) * MINUTES_PER_KM);
}
