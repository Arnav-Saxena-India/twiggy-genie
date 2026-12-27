import assert from "node:assert/strict";
import { test } from "node:test";
import { config } from "./config.js";
import { distanceKm, etaMinutes } from "./services/eta.js";
import { isOpenAt, opensAt } from "./services/openingHours.js";

const home = { lat: 12.9716, lng: 77.5946 };

test("distance between Bengaluru and Chennai is about 290 km", () => {
  const km = distanceKm(home, { lat: 13.0827, lng: 80.2707 });
  assert.ok(km > 285 && km < 295, `got ${km}`);
});

test("ETA is prep time plus travel time", () => {
  assert.equal(etaMinutes(15, home, home), 15);
  // 0.09 degrees of latitude = 10.007 km = 30.02 min, rounded up
  assert.equal(etaMinutes(15, home, { lat: home.lat + 0.09, lng: home.lng }), 46);
});

test("opening hours are checked in IST", () => {
  config.ENFORCE_OPENING_HOURS = true;
  // IST = UTC + 5:30
  const day = { isOpen: true, openHours: "10:00-23:00" };
  assert.equal(isOpenAt(day, new Date("2026-12-26T04:29:00Z")), false); // 09:59
  assert.equal(isOpenAt(day, new Date("2026-12-26T04:30:00Z")), true); // 10:00
  assert.equal(isOpenAt(day, new Date("2026-12-26T17:30:00Z")), false); // 23:00

  const night = { isOpen: true, openHours: "18:00-02:00" };
  assert.equal(isOpenAt(night, new Date("2026-12-26T18:30:00Z")), true); // 00:00
  assert.equal(isOpenAt(night, new Date("2026-12-26T20:30:00Z")), false); // 02:00
  assert.equal(isOpenAt(night, new Date("2026-12-26T06:30:00Z")), false); // 12:00

  const closed = { isOpen: false, openHours: "10:00-23:00" };
  assert.equal(isOpenAt(closed, new Date("2026-12-26T06:30:00Z")), false);

  assert.equal(opensAt(day, new Date("2026-12-26T04:29:00Z")), "10:00"); // closed because of the hours
  assert.equal(opensAt(day, new Date("2026-12-26T04:30:00Z")), null); // open
  assert.equal(opensAt(closed, new Date("2026-12-26T04:29:00Z")), null); // switched off, so no opening time

  // with the flag off, hours are ignored but isOpen: false still counts
  config.ENFORCE_OPENING_HOURS = false;
  assert.equal(isOpenAt(day, new Date("2026-12-26T04:29:00Z")), true);
  assert.equal(isOpenAt(closed, new Date("2026-12-26T06:30:00Z")), false);
});
