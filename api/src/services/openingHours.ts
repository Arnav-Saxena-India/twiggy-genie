import { config } from "../config.js";

type Hours = { isOpen: boolean; openHours: string };

// isOpen in the dataset is a master switch, the hours only matter if it is true. Hours are IST.
export function isOpenAt(restaurant: Hours, now: Date) {
  if (!restaurant.isOpen) return false;
  if (!config.ENFORCE_OPENING_HOURS) return true;

  const [open, close] = restaurant.openHours.split("-");
  const time = now.toLocaleTimeString("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
  });

  // "HH:MM" strings compare correctly as plain text
  const crossesMidnight = close < open; // e.g. 18:00-02:00
  if (crossesMidnight) return time >= open || time < close;
  return time >= open && time < close;
}

// When it opens again, or null if it's open now or switched off completely.
export function opensAt(restaurant: Hours, now: Date) {
  if (!restaurant.isOpen || isOpenAt(restaurant, now)) return null;
  return restaurant.openHours.split("-")[0];
}
