import { dishPhoto } from "../lib/food";
import type { DishPick } from "../lib/nextSteps";
import { rupees } from "../lib/toolSummary";
import { Photo } from "./Photo";
import { VegMark } from "./VegMark";

// Adding goes through Genie like any other message, so every dish is still checked.
export function DishCards({ dishes, onAdd }: { dishes: DishPick[]; onAdd: (dish: DishPick) => void }) {
  if (dishes.length === 0) return null;
  return (
    <ul className="menu dishes" aria-label="Dishes you can add">
      {dishes.map((dish) => (
        <li key={dish.id}>
          <Photo src={dishPhoto(dish.name)} />
          <span>
            {dish.vegType && <VegMark type={dish.vegType} />} {dish.name}
            <small>
              {dish.restaurant}
              {dish.rating !== undefined && `, dish rated ${dish.rating}`}
            </small>
          </span>
          <span className="amount">{rupees(dish.price)}</span>
          <button className="quiet" aria-label={`Add ${dish.name} from ${dish.restaurant}`} onClick={() => onAdd(dish)}>
            Add
          </button>
        </li>
      ))}
    </ul>
  );
}
