"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorText } from "../lib/client";
import { dishPhoto, groupMenu, type MenuDish, type Restaurant, restaurantPhoto, splitName } from "../lib/food";
import { rupees } from "../lib/toolSummary";
import { useApp } from "./AppProvider";
import { CartPanel } from "./CartPanel";
import { Rating } from "./Home";
import { Icon } from "./Icon";
import { Photo } from "./Photo";
import { Stepper } from "./Stepper";
import { VegMark } from "./VegMark";

type Place = Omit<Restaurant, "etaMinutes"> & { dishes: MenuDish[] };

export function Menu({ id }: { id: string }) {
  const { profile, cart, busy, addDish, setQty, askGenie } = useApp();
  const [place, setPlace] = useState<Place>();
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [vegOnly, setVegOnly] = useState(false);

  useEffect(() => {
    api<{ restaurant: Place }>(`/restaurants/${id}/menu`)
      .then((data) => setPlace(data.restaurant))
      .catch((err) => setError(errorText(err)));
  }, [id]);

  if (!place) {
    return (
      <main className="with-bill">
        <div>{error ? <p className="error" role="alert">{error}</p> : <p role="status">Loading the menu</p>}</div>
      </main>
    );
  }

  const matching = place.dishes.filter(
    (dish) => (!vegOnly || dish.vegType === "veg") && dish.name.toLowerCase().includes(text.trim().toLowerCase()),
  );
  const groups = groupMenu(matching);
  const blocked = place.dishes.filter((dish) => dish.problem).length;

  return (
    <main className="with-bill">
      <div>
        <Link href="/" className="back">
          All restaurants
        </Link>
        <section className="banner">
          <Photo src={restaurantPhoto(place)} eager />
          <div>
            <h1>{place.name}</h1>
            <p>
              <Rating value={place.rating} /> {place.cuisine}, {"₹".repeat(place.priceBand)}
            </p>
            <p>{place.isOpen ? `Open, hours ${place.openHours.replace("-", " to ")}` : `Closed now, hours ${place.openHours.replace("-", " to ")}`}</p>
            <button className="quiet" onClick={() => askGenie(`What's good at ${place.name}?`)}>
              Ask Genie what's good here
            </button>
          </div>
        </section>

        <div className="filters">
          <label className="search">
            <Icon name="search" />
            <input
              type="search"
              aria-label="Search this menu"
              placeholder="Search this menu"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </label>
          {profile?.diet !== "veg" && profile?.diet !== "jain" && (
            <button className="chip" aria-pressed={vegOnly} onClick={() => setVegOnly(!vegOnly)}>
              Veg only
            </button>
          )}
        </div>
        {blocked > 0 && (
          <p className="note">
            Checked for you: {blocked} of {place.dishes.length} dishes don't fit your diet or allergies
          </p>
        )}
        {groups.length === 0 && <p>Nothing on this menu matches that.</p>}

        {groups.map((group) => (
          <section key={group.name} className={group.allowed ? "dish" : "dish blocked"} aria-label={group.name}>
            <Photo src={dishPhoto(group.name)} />
            <div>
              <h2>{group.name}</h2>
              <ul>
                {group.sizes.map((dish) => {
                  const inCart = cart?.items.find((item) => item.dishId === dish.id && !item.addedByFriend);
                  return (
                    <li key={dish.id}>
                      <VegMark type={dish.vegType} />
                      <span>
                        {splitName(dish.name).size ?? "Classic"} <strong className="amount">{rupees(dish.price)}</strong>
                        <small>{dish.problem ?? `Rated ${dish.rating}, spice ${dish.spiceLevel} of 5`}</small>
                      </span>
                      {inCart ? (
                        <Stepper name={dish.name} qty={inCart.qty} disabled={busy} onChange={(qty) => setQty(inCart.id, qty)} />
                      ) : (
                        !dish.problem && (
                          <button
                            className="add"
                            disabled={busy || !place.isOpen}
                            aria-label={`Add ${dish.name}, ${rupees(dish.price)}`}
                            onClick={() => addDish(dish.id, place)}
                          >
                            Add
                          </button>
                        )
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        ))}
      </div>
      <CartPanel checkout />
    </main>
  );
}
