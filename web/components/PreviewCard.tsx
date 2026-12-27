import { type Preview, previewWarnings } from "../lib/pendingPreview";
import { rupees } from "../lib/toolSummary";

type Props = { preview: Preview; budget?: number | null; busy: boolean; onConfirm: () => void; onChange: () => void };

// Stays above the input until the order is placed or changed.
export function PreviewCard({ preview, budget, busy, onConfirm, onChange }: Props) {
  return (
    <section className="preview" aria-label="Order preview">
      <h2>Ready to order?</h2>
      <p>
        {preview.restaurant.name}: {preview.items.map((item) => `${item.name} × ${item.qty}`).join(", ")}
      </p>
      <p>
        <strong>{rupees(preview.total)}</strong> with {rupees(preview.delivery_fee)} delivery, about {preview.eta_minutes} min
      </p>
      <p>To {preview.delivery_address}</p>
      {previewWarnings(preview, budget).map((warning) => (
        <p key={warning} className="warn">
          {warning}
        </p>
      ))}
      <div className="actions">
        <button className="go" disabled={busy} onClick={onConfirm}>
          Place order, {rupees(preview.total)}
        </button>
        <button className="quiet" disabled={busy} onClick={onChange}>
          Change something
        </button>
      </div>
    </section>
  );
}
