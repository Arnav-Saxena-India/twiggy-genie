type Hours = { isOpen: boolean; openHours: string };

// The dataset's isOpen flag means "taking orders at all". The hours are in Indian time (IST).
export function isOpenAt(restaurant: Hours, now: Date) {
  if (!restaurant.isOpen) return false;

  const [open, close] = restaurant.openHours.split("-");
  const time = now.toLocaleTimeString("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
  });

  // "HH:MM" strings sort in time order, so they can be compared directly.
  const crossesMidnight = close < open; // e.g. 18:00-02:00
  if (crossesMidnight) return time >= open || time < close;
  return time >= open && time < close;
}
