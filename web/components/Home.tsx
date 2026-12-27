"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";
import { api, errorText } from "../lib/client";
import { CUISINES, dishPhoto, type Filters, filterRestaurants, IDEAS, type Restaurant, restaurantPhoto } from "../lib/food";
import { useApp } from "./AppProvider";
import { FoodRules } from "./FoodRules";
import { Icon } from "./Icon";
import { OrderTracker } from "./OrderTracker";
import { Photo } from "./Photo";

const NO_FILTERS: Filters = { text: "", cuisine: null, open: false, topRated: false, fast: false };
const TOGGLES = [
  { key: "open", label: "Open now" },
  { key: "topRated", label: "Rated 4 and up" },
  { key: "fast", label: "Under 30 min" },
] as const;

export function Home() {
  const { profile, orders, askGenie } = useApp();
  const [restaurants, setRestaurants] = useState<Restaurant[]>();
  const [error, setError] = useState("");
  const [filters, setFilters] = useState(NO_FILTERS);
  const [wish, setWish] = useState("");

  const city = profile?.city;
  useEffect(() => {
    if (!city) return;
    setError("");
    api<{ restaurants: Restaurant[] }>("/restaurants")
      .then((data) => setRestaurants(data.restaurants))
      .catch((err) => setError(errorText(err)));
  }, [city]);

  function ask(event: FormEvent) {
    event.preventDefault();
    askGenie(wish);
  }

  const active = orders.filter(({ status }) => status !== "DELIVERED" && status !== "CANCELLED");
  const shown = restaurants && filterRestaurants(restaurants, filters);

  return (
    <main className="home">
      <section className="board">
        <div>
          <h1>What do you feel like eating?</h1>
          <form onSubmit={ask}>
            <input
              aria-label="Tell Genie what you want"
              placeholder="Two dosas under ₹500, not too spicy"
              value={wish}
              onChange={(event) => setWish(event.target.value)}
            />
            <button>Ask Genie</button>
          </form>
          <p className="ideas">
            {IDEAS.map(({ text }) => (
              <button key={text} onClick={() => askGenie(text)}>
                {text}
              </button>
            ))}
          </p>
        </div>
        <Photo src={dishPhoto("Veg Thali (Coastal)")} eager />
      </section>

      <OrderTracker orders={active} />

      <section aria-labelledby="cuisines">
        <h2 id="cuisines">Pick a cuisine</h2>
        <ul className="cuisines">
          {Object.entries(CUISINES).map(([cuisine, [dish]]) => (
            <li key={cuisine}>
              <button
                aria-pressed={filters.cuisine === cuisine}
                onClick={() => setFilters({ ...filters, cuisine: filters.cuisine === cuisine ? null : cuisine })}
              >
                <Photo src={dishPhoto(dish)} eager />
                {cuisine}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="places">
        <div className="places-head">
          <h2 id="places">
            {filters.cuisine ?? "Restaurants"} in {city ?? "your city"}
          </h2>
          <FoodRules />
        </div>
        <div className="filters">
          <label className="search">
            <Icon name="search" />
            <input
              type="search"
              aria-label="Search restaurants and dishes"
              placeholder="Search a restaurant or dish"
              value={filters.text}
              onChange={(event) => setFilters({ ...filters, text: event.target.value })}
            />
          </label>
          {TOGGLES.map(({ key, label }) => (
            <button
              key={key}
              className="chip"
              aria-pressed={filters[key]}
              onClick={() => setFilters({ ...filters, [key]: !filters[key] })}
            >
              {label}
            </button>
          ))}
        </div>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {!shown && !error && <p role="status">Loading restaurants. The first visit in a while can take a minute</p>}
        {shown?.length === 0 && (
          <div className="empty">
            <p>No restaurant matches that.</p>
            <button className="quiet" onClick={() => setFilters(NO_FILTERS)}>
              Clear filters
            </button>
            {filters.text && <button onClick={() => askGenie(filters.text)}>Ask Genie for “{filters.text}”</button>}
          </div>
        )}
        <ul className="places">
          {shown?.map((place) => (
            <li key={place.id} className={place.isOpen ? undefined : "closed"}>
              <Link href={`/restaurant/${place.id}`}>
                <Photo src={restaurantPhoto(place)} />
                <span className="place-name">
                  <strong>{place.name}</strong>
                  <Rating value={place.rating} />
                </span>
                <span>
                  {place.cuisine}, {"₹".repeat(place.priceBand)}
                </span>
                <span>{place.isOpen ? `${place.etaMinutes} min` : `Closed, opens ${place.openHours.split("-")[0]}`}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <p>
        <Link href="/credits">Photo credits</Link>
      </p>
    </main>
  );
}

export function Rating({ value }: { value: number }) {
  return (
    <span className="rating" aria-label={`Rated ${value} out of 5`}>
      {value.toFixed(1)} ★
    </span>
  );
}
