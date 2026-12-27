import type { DishPick } from "../lib/nextSteps";
import { rupees } from "../lib/toolSummary";
import { VegMark } from "./VegMark";

// Adding goes through Genie like any other message, so every dish is still checked.
export function DishCards({ dishes, onAdd }: { dishes: DishPick[]; onAdd: (dish: DishPick) => void }) {
  if (dishes.length === 0) return null;
  return (
    <ul className="dishes" aria-label="Dishes you can add">
      {dishes.map((dish) => (
        <li key={dish.id}>
          <p className="dish-name">
            {dish.vegType && <VegMark type={dish.vegType} />} {dish.name}
          </p>
          <small>
            {dish.restaurant}
            {dish.rating !== undefined && `, rated ${dish.rating}`}
          </small>
          <div>
            <strong className="amount">{rupees(dish.price)}</strong>
            <button aria-label={`Add ${dish.name} from ${dish.restaurant}`} onClick={() => onAdd(dish)}>
              Add
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
