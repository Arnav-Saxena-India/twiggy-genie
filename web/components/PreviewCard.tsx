import type { Preview } from "../lib/pendingPreview";
import { rupees } from "../lib/toolSummary";

// Stays above the input until the order is placed or changed.
export function PreviewCard({ preview }: { preview: Preview }) {
  return (
    <section className="preview" aria-label="Order preview">
      <h2>Waiting for your yes</h2>
      <p>
        {preview.restaurant.name}: {preview.items.map((item) => `${item.name} × ${item.qty}`).join(", ")}
      </p>
      <p>
        <strong>{rupees(preview.total)}</strong> with {rupees(preview.delivery_fee)} delivery, about {preview.eta_minutes} min
      </p>
      <p>To {preview.delivery_address}</p>
    </section>
  );
}
