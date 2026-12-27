import { VegMark, type VegType } from "./VegMark";

export type Profile = {
  email: string;
  name: string;
  address: string;
  city: string;
  diet: string;
  allergens: string[];
  defaultBudget: number | null;
};

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
export const DIETS: Record<string, { label: string; hint: string; mark: VegType }> = {
  veg: { label: "Vegetarian", hint: "No meat, fish or egg", mark: "veg" },
  jain: { label: "Jain", hint: "Only Jain-friendly dishes", mark: "veg" },
  eggetarian: { label: "Eggetarian", hint: "Vegetarian and egg", mark: "egg" },
  nonveg: { label: "Non-vegetarian", hint: "Everything", mark: "nonveg" },
};
export const ALLERGENS: Record<string, string> = {
  gluten: "Gluten",
  dairy: "Milk",
  peanut: "Peanuts",
  tree_nut: "Tree nuts",
  soy: "Soy",
  egg: "Egg",
  shellfish: "Shellfish",
};

export function NameField({ name }: { name?: string }) {
  return (
    <label>
      Name
      <input name="name" autoComplete="name" required maxLength={100} defaultValue={name} />
    </label>
  );
}

// Used on both the signup and the profile page.
export function ProfileFields({ profile }: { profile?: Profile }) {
  return (
    <>
      <NameField name={profile?.name} />
      <label>
        Delivery address
        <input name="address" autoComplete="street-address" required maxLength={300} defaultValue={profile?.address} />
      </label>
      <label>
        City
        <select name="city" defaultValue={profile?.city}>
          {CITIES.map((city) => (
            <option key={city}>{city}</option>
          ))}
        </select>
      </label>
      <DietFields profile={profile} />
      <label>
        Budget per order in ₹ (optional)
        <input name="defaultBudget" type="number" min={1} max={1000000} defaultValue={profile?.defaultBudget ?? ""} />
      </label>
    </>
  );
}

// Guests in a group order only fill in these and their name.
export function DietFields({ profile }: { profile?: Profile }) {
  return (
    <>
      <fieldset className="diets">
        <legend>What do you eat?</legend>
        {Object.entries(DIETS).map(([value, { label, hint, mark }]) => (
          <label key={value}>
            <input type="radio" name="diet" value={value} defaultChecked={value === (profile?.diet ?? "veg")} />
            <VegMark type={mark} />
            <span>
              {label}
              <small>{hint}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset className="allergies">
        <legend>Any allergies?</legend>
        {Object.entries(ALLERGENS).map(([value, label]) => (
          <label key={value}>
            <input type="checkbox" name="allergens" value={value} defaultChecked={profile?.allergens.includes(value)} />
            {label}
          </label>
        ))}
      </fieldset>
    </>
  );
}

export function readProfile(form: FormData) {
  const budget = form.get("defaultBudget");
  return {
    name: form.get("name"),
    address: form.get("address"),
    city: form.get("city"),
    diet: form.get("diet"),
    allergens: form.getAll("allergens"),
    defaultBudget: budget ? Number(budget) : null,
  };
}
