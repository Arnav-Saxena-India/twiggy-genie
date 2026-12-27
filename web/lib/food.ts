// The dishes each cuisine has in the dataset. Used for photos and so that searching "dosa" finds the right places.
export const CUISINES: Record<string, string[]> = {
  "South Indian": ["Masala Dosa", "Idli Sambar", "Medu Vada", "Mysore Masala Dosa", "Lemon Rice", "Rava Upma", "Chettinad Chicken"],
  "North Indian": ["Butter Chicken", "Chole Bhature", "Dal Makhani", "Paneer Butter Masala", "Aloo Paratha", "Kadai Paneer", "Rogan Josh", "Jeera Rice"],
  Biryani: ["Hyderabadi Chicken Biryani", "Veg Dum Biryani", "Mutton Biryani", "Paneer Biryani", "Egg Biryani"],
  "Street Food": ["Pani Puri", "Pav Bhaji", "Vada Pav", "Bhel Puri", "Dabeli", "Chicken Kathi Roll"],
  Chinese: ["Veg Hakka Noodles", "Chilli Paneer", "Schezwan Fried Rice", "Kung Pao Chicken", "Veg Manchurian", "Egg Fried Rice"],
  Seafood: ["Prawn Curry", "Fish Fry", "Crab Masala", "Veg Thali (Coastal)"],
  Healthy: ["Quinoa Salad", "Sprouts Chaat", "Grilled Chicken Bowl", "Millet Khichdi", "Paneer Tikka Salad"],
  Desserts: ["Gulab Jamun", "Rasmalai", "Chocolate Brownie", "Fruit Custard", "Peanut Chikki"],
};

// "Masala Dosa (Large)" -> the dish and its size
export function splitName(name: string) {
  const match = name.match(/^(.*) \((Regular|Large|Special|Combo)\)$/);
  return match ? { dish: match[1], size: match[2] } : { dish: name, size: null };
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
export const dishPhoto = (name: string) => `/dishes/${slug(splitName(name).dish)}.webp`;

// Places with the same cuisine get different photos, but always the same one for a place.
export function restaurantPhoto({ id, cuisine }: { id: string; cuisine: string }) {
  const dishes = CUISINES[cuisine];
  return dishes && dishPhoto(dishes[Number(id.slice(1)) % dishes.length]);
}

export type Restaurant = {
  id: string;
  name: string;
  cuisine: string;
  rating: number;
  priceBand: number;
  openHours: string;
  isOpen: boolean;
  opensAt: string | null; // only set when it's closed because of its hours
  etaMinutes: number;
};
export type Filters = { text: string; cuisine: string | null; open: boolean; topRated: boolean; fast: boolean };

export const closedLabel = ({ opensAt }: Pick<Restaurant, "opensAt">) => (opensAt ? `Closed, opens ${opensAt}` : "Closed");

export function filterRestaurants(restaurants: Restaurant[], { text, cuisine, open, topRated, fast }: Filters) {
  const query = text.trim().toLowerCase();
  const matches = (value: string) => value.toLowerCase().includes(query);
  return restaurants
    .filter(
      (r) =>
        (!cuisine || r.cuisine === cuisine) &&
        (!open || r.isOpen) &&
        (!topRated || r.rating >= 4) &&
        (!fast || r.etaMinutes <= 30) &&
        (matches(r.name) || matches(r.cuisine) || (CUISINES[r.cuisine] ?? []).some(matches)),
    )
    .sort((a, b) => Number(b.isOpen) - Number(a.isOpen)); // closed places last, the rest keep the API's order
}

export type MenuDish = {
  id: string;
  name: string;
  vegType: "veg" | "egg" | "nonveg";
  price: number;
  rating: number;
  spiceLevel: number;
  problem: string | null;
};

// One entry per dish with all its sizes. Dishes the user can't have in any size go last.
export function groupMenu(dishes: MenuDish[]) {
  const groups = new Map<string, MenuDish[]>();
  for (const dish of dishes) {
    const { dish: name } = splitName(dish.name);
    groups.set(name, [...(groups.get(name) ?? []), dish]);
  }
  return [...groups]
    .map(([name, sizes]) => ({
      name,
      sizes: sizes.sort((a, b) => a.price - b.price),
      allowed: sizes.some((dish) => !dish.problem),
    }))
    .sort((a, b) => Number(b.allowed) - Number(a.allowed));
}

export const IDEAS = [
  { text: "Something spicy under ₹300", photo: dishPhoto("Chilli Paneer") },
  { text: "A light lunch, no onion", photo: dishPhoto("Quinoa Salad") },
  { text: "My usual", photo: dishPhoto("Masala Dosa") },
];
