"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { rupees } from "../lib/toolSummary";
import { useApp } from "./AppProvider";
import { Icon } from "./Icon";

const TABS = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/genie", label: "Genie", icon: "chat" },
  { href: "/orders", label: "Orders", icon: "orders" },
  { href: "/profile", label: "Profile", icon: "user" },
] as const;

// Top bar on wide screens, tabs at the bottom on phones.
export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { profile, cart, notice } = useApp();
  const count = cart?.items.reduce((sum, item) => sum + item.qty, 0) ?? 0;

  return (
    <div className="app">
      <header className="top">
        <Link href="/" className="plate" aria-label="Twiggy Genie, home">
          Genie
        </Link>
        {profile && (
          <Link href="/profile" className="place" aria-label={`Delivering to ${profile.address}. Change it`}>
            <Icon name="pin" />
            <span>
              <strong>{profile.city}</strong>
              <small>{profile.address}</small>
            </span>
          </Link>
        )}
        <nav aria-label="Main">
          {TABS.map(({ href, label, icon }) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
              <Icon name={icon} />
              {label}
            </Link>
          ))}
        </nav>
        <Link href="/cart" className="cart-link" aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}>
          <Icon name="bag" />
          {count > 0 && <b key={count}>{count}</b>}
        </Link>
      </header>

      {children}

      <p className="notice" role="alert">
        {notice}
      </p>
      {cart && count > 0 && path !== "/cart" && (
        <Link href="/cart" className="cart-bar">
          <span>
            {count} {count === 1 ? "item" : "items"} from {cart.restaurant?.name}
          </span>
          <strong>View cart, {rupees(cart.total)}</strong>
        </Link>
      )}
    </div>
  );
}
