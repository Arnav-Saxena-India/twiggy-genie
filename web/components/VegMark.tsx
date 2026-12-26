const LABELS = { veg: "Veg", egg: "Contains egg", nonveg: "Non-veg" };
export type VegType = keyof typeof LABELS;

export function VegMark({ type }: { type: VegType }) {
  return <span className={`mark ${type}`} role="img" aria-label={LABELS[type]} />;
}
