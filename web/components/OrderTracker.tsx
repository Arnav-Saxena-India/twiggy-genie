import { rupees } from "../lib/toolSummary";
import { type LiveOrder, STEPS } from "../lib/useLiveEvents";

// Live status of recent orders.
export function OrderTracker({ orders }: { orders: LiveOrder[] }) {
  const statuses = Object.keys(STEPS);
  return (
    <div role="status" className="trackers">
      {orders.map(({ id, status, details }) => (
        <div key={id} className={status === "DELIVERED" ? "tracker delivered" : "tracker"}>
          <strong>
            {details
              ? details.items.map((item) => `${item.dish.name} × ${item.qty}`).join(", ")
              : `Order ${id.slice(0, 4)}`}
          </strong>
          {details && (
            <small>
              {details.restaurant.name}, {rupees(details.total)}
            </small>
          )}
          {status === "CANCELLED" ? (
            <p>Cancelled</p>
          ) : (
            <ol>
              {Object.entries(STEPS).map(([step, label], index) => (
                <li
                  key={step}
                  className={index <= statuses.indexOf(status) ? "done" : undefined}
                  aria-current={step === status ? "step" : undefined}
                >
                  {label}
                </li>
              ))}
            </ol>
          )}
        </div>
      ))}
    </div>
  );
}
