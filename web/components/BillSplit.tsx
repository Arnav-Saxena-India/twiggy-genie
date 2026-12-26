import { rupees } from "../lib/toolSummary";

export type Share = { name: string; subtotal: number; delivery: number; total: number };

export function BillSplit({ split }: { split: Share[] }) {
  if (split.length < 2) return null;
  return (
    <section className="split">
      <h3>Who pays what</h3>
      <ul>
        {split.map((person, index) => (
          <li key={index}>
            <span>
              {person.name} <small>with {rupees(person.delivery)} delivery</small>
            </span>
            <span className="amount">{rupees(person.total)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
