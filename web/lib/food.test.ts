import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { closedLabel, CUISINES, dishPhoto, filterRestaurants, groupMenu, type MenuDish, type Restaurant, splitName } from "./food";

const load = (name: string) => JSON.parse(readFileSync(new URL(`../../data/twiggy_genie_v1/${name}.json`, import.meta.url), "utf8"));

test("every dish in the dataset has a photo and is listed under its cuisine", () => {
  const cuisines = new Map(load("restaurants").map((r: any) => [r.id, r.cuisine]));
  for (const { name, restaurant_id } of load("dishes")) {
    assert.ok(existsSync(new URL(`../public${dishPhoto(name)}`, import.meta.url)), `no photo for ${name}`);
    assert.ok(CUISINES[cuisines.get(restaurant_id) as string].includes(splitName(name).dish), name);
  }
});

test("search finds places by name, cuisine or dish, and closed ones go last", () => {
  const place = (id: string, name: string, cuisine: string, isOpen = true) =>
    ({ id, name, cuisine, isOpen, rating: 4.5, etaMinutes: 25 }) as Restaurant;
  const all = [place("R1", "Closed Cafe", "Biryani", false), place("R2", "Dosa Hut", "South Indian"), place("R3", "Royal", "Biryani")];
  const find = (text: string, extra = {}) =>
    filterRestaurants(all, { text, cuisine: null, open: false, topRated: false, fast: false, ...extra }).map((r) => r.id);
  assert.deepEqual(find(""), ["R2", "R3", "R1"]);
  assert.deepEqual(find("IDLI"), ["R2"]);
  assert.deepEqual(find("biryani", { open: true }), ["R3"]);
  assert.deepEqual(find("pizza"), []);
});

test("menu groups sizes and puts dishes you can't have last", () => {
  const dish = (name: string, price: number, problem: string | null = null) => ({ id: name, name, price, problem }) as MenuDish;
  const groups = groupMenu([
    dish("Lemon Rice", 90, "peanut"),
    dish("Veg Thali (Coastal) (Large)", 300),
    dish("Veg Thali (Coastal)", 200),
  ]);
  assert.deepEqual(groups.map((group) => [group.name, group.sizes.length, group.allowed]), [
    ["Veg Thali (Coastal)", 2, true],
    ["Lemon Rice", 1, false],
  ]);
});

test("the closed label only has a time when the place opens again", () => {
  assert.equal(closedLabel({ opensAt: null }), "Closed");
  assert.equal(closedLabel({ opensAt: "10:00" }), "Closed, opens 10:00");
});
