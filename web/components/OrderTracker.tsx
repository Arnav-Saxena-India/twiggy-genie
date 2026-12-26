import { type OrderStatus, STEPS } from "../lib/useLiveEvents";

// Live status of recent orders.
export function OrderTracker({ orders }: { orders: Record<string, OrderStatus> }) {
  const statuses = Object.keys(STEPS);
  return (
    <div role="status">
      {Object.entries(orders).map(([id, status]) => (
        <div key={id} className="tracker">
          <strong>Order {id.slice(0, 4)}</strong>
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
