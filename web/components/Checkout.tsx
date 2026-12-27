"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorText } from "../lib/client";
import { rupees } from "../lib/toolSummary";
import { useApp } from "./AppProvider";

type Preview = {
  confirmationId: string;
  needsHighValueConfirm: boolean;
  overBudget: boolean;
  etaMinutes: number;
  deliveryAddress: string;
  cart: { total: number };
};

// The same two steps Genie takes: preview, then place. CartPanel resets this when the cart changes.
export function Checkout() {
  const router = useRouter();
  const { loadCart, profile } = useApp();
  const [preview, setPreview] = useState<Preview>();
  const [sure, setSure] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setPreview(undefined); // expired or changed, so it has to be reviewed again
      setError(errorText(err));
    }
    setBusy(false);
  }

  const review = () => run(async () => setPreview((await api<{ preview: Preview }>("/orders/preview", "POST")).preview));
  const place = () =>
    run(async () => {
      await api("/orders", "POST", { confirmationId: preview!.confirmationId, confirmHighValue: sure });
      router.push("/orders");
      await loadCart();
    });

  return (
    <div className="checkout">
      {error && <p role="alert">{error}</p>}
      {!preview ? (
        <button disabled={busy} onClick={review}>
          {busy ? "Checking your order" : "Review order"}
        </button>
      ) : (
        <>
          <p>
            <strong>To {preview.deliveryAddress}</strong>
          </p>
          <p>Arrives in about {preview.etaMinutes} min</p>
          {preview.overBudget && <p className="warn">Over your {profile?.defaultBudget ? `${rupees(profile.defaultBudget)} ` : ""}budget</p>}
          {preview.needsHighValueConfirm && (
            <label className="check">
              <input type="checkbox" checked={sure} onChange={(event) => setSure(event.target.checked)} />
              Yes, I want to spend {rupees(preview.cart.total)}
            </label>
          )}
          <button className="go" disabled={busy || (preview.needsHighValueConfirm && !sure)} onClick={place}>
            {busy ? "Placing your order" : `Place order, ${rupees(preview.cart.total)}`}
          </button>
        </>
      )}
    </div>
  );
}
