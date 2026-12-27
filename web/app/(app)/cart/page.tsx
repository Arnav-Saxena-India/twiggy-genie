import { CartPanel } from "../../../components/CartPanel";

export default function CartPage() {
  return (
    <main className="narrow cart-page">
      <h1>Your cart</h1>
      <CartPanel checkout />
    </main>
  );
}
