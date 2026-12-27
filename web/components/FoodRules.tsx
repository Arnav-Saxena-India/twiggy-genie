"use client";

import Link from "next/link";
import { rupees } from "../lib/toolSummary";
import { useApp } from "./AppProvider";
import { ALLERGENS, DIETS } from "./ProfileFields";
import { VegMark } from "./VegMark";

// The rules every dish is checked against.
export function FoodRules() {
  const { profile } = useApp();
  if (!profile) return null;

  const { label, mark } = DIETS[profile.diet];
  const rules = [
    label,
    ...profile.allergens.map((allergen) => `No ${ALLERGENS[allergen].toLowerCase()}`),
    ...(profile.defaultBudget ? [`Budget ${rupees(profile.defaultBudget)}`] : []),
  ].join(", ");
  return (
    <Link href="/profile" className="rules" aria-label={`Your food rules: ${rules}. Change them`}>
      <VegMark type={mark} />
      {rules}
    </Link>
  );
}
