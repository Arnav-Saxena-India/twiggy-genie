import type { ReactNode } from "react";
import { dishPhoto } from "../lib/food";
import { Photo } from "./Photo";

const DISHES = ["Masala Dosa", "Butter Chicken", "Pani Puri", "Hyderabadi Chicken Biryani", "Gulab Jamun", "Veg Hakka Noodles"];

export function AuthPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="auth">
      <div className="spread" aria-hidden="true">
        {DISHES.map((dish) => (
          <Photo key={dish} src={dishPhoto(dish)} eager />
        ))}
      </div>
      <div className="auth-form">
        <p className="plate">Genie</p>
        <h1>{title}</h1>
        {children}
      </div>
    </main>
  );
}
