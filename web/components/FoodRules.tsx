"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { rupees } from "../lib/toolSummary";
import { ALLERGENS, DIETS, type Profile } from "./ProfileFields";
import { VegMark, type VegType } from "./VegMark";

const MARKS: Record<string, VegType> = { veg: "veg", jain: "veg", eggetarian: "egg", nonveg: "nonveg" };

// The rules every dish is checked against, always in view.
export function FoodRules() {
  const [profile, setProfile] = useState<Profile>();
  useEffect(() => {
    fetch("/api/backend/me")
      .then(async (res) => res.ok && setProfile((await res.json()).user))
      .catch(() => {}); // the bill already says when the API can't be reached
  }, []);
  if (!profile) return null;

  const rules = [
    DIETS[profile.diet],
    ...profile.allergens.map((allergen) => `No ${ALLERGENS[allergen].toLowerCase()}`),
    ...(profile.defaultBudget ? [`Budget ${rupees(profile.defaultBudget)}`] : []),
  ];
  return (
    <Link href="/profile" className="rules" aria-label={`Your food rules: ${rules.join(", ")}. Change them`}>
      <VegMark type={MARKS[profile.diet]} />
      {rules.join(", ")}
    </Link>
  );
}
