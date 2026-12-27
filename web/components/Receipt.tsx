import { rupees } from "../lib/toolSummary";
import { type LiveOrder, STEPS } from "../lib/useLiveEvents";

// The last order, shown in the bill until a new one is started.
export function Receipt({ order }: { order: LiveOrder }) {
  if (!order.details || order.status === "CANCELLED") return null;
  const { restaurant, items, total } = order.details;
  const delivery = total - items.reduce((sum, item) => sum + item.price * item.qty, 0);
  return (
    <section aria-label="Your last order">
      <h2>{restaurant.name}</h2>
      <p className="stamp">{STEPS[order.status]}</p>
      <ul className="receipt">
        {items.map((item) => (
          <li key={item.dishId}>
            <span>
              {item.dish.name} × {item.qty}
            </span>
            <span className="amount">{rupees(item.price * item.qty)}</span>
          </li>
        ))}
        <li>
          <span>Delivery</span>
          <span className="amount">{rupees(delivery)}</span>
        </li>
      </ul>
      <p className="total">
        Total <span>{rupees(total)}</span>
      </p>
    </section>
  );
}
