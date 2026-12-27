"use client";

import { Chat, useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolName, isToolUIPart, type UIMessage } from "ai";
import { useRouter } from "next/navigation";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { api, errorText } from "../lib/client";
import { type LiveOrder, useLiveEvents } from "../lib/useLiveEvents";
import type { Share } from "./BillSplit";
import type { Profile } from "./ProfileFields";
import type { VegType } from "./VegMark";

export type Cart = {
  restaurant: { id: string; name: string } | null;
  items: {
    id: string;
    dishId: string;
    name: string;
    vegType: VegType;
    qty: number;
    lineTotal: number;
    addedBy: { name: string };
    addedByFriend: boolean;
  }[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  split: Share[];
};

type App = {
  profile?: Profile;
  setProfile: (profile: Profile) => void;
  cart?: Cart;
  cartFailed: boolean;
  busy: boolean; // the cart is changing
  loadCart: () => Promise<void>;
  addDish: (dishId: string, restaurant: { id: string; name: string }) => Promise<void>;
  setQty: (itemId: string, qty: number) => Promise<void>;
  orders: LiveOrder[];
  groupNews: string[];
  chat: Chat<UIMessage>;
  askGenie: (text: string) => void;
  notice: string;
  setNotice: (text: string) => void;
};

const AppContext = createContext<App | null>(null);

export function useApp() {
  const app = useContext(AppContext);
  if (!app) throw new Error("useApp only works inside AppProvider");
  return app;
}

const CART_TOOLS = ["add_to_cart", "remove_from_cart", "view_cart", "preview_order", "place_order"];
const NOTICE_MS = 6000;

// Everything the pages share. It stays while you move between pages, so the chat isn't lost when you browse.
export function AppProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile>();
  const [cart, setCart] = useState<Cart>();
  const [cartFailed, setCartFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [chat] = useState(() => new Chat({ transport: new DefaultChatTransport({ api: "/api/chat" }) }));
  const { orders, groupNews } = useLiveEvents();

  const loadCart = useCallback(async () => {
    try {
      setCart((await api<{ cart: Cart }>("/cart")).cart);
      setCartFailed(false);
    } catch {
      setCartFailed(true);
    }
  }, []);

  useEffect(() => {
    api<{ user: Profile }>("/me")
      .then(({ user }) => setProfile(user))
      .catch((err) => setNotice(errorText(err)));
  }, []);

  useEffect(() => {
    loadCart();
  }, [loadCart, groupNews.length]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  async function change(action: () => Promise<{ cart: Cart }>) {
    setBusy(true);
    try {
      setCart((await action()).cart);
      setNotice("");
    } catch (err) {
      setNotice(errorText(err));
      await loadCart(); // it may be half changed
    }
    setBusy(false);
  }

  const post = (dishId: string) => api<{ cart: Cart }>("/cart/items", "POST", { dishId, qty: 1 });

  async function addDish(dishId: string, restaurant: { id: string; name: string }) {
    await change(async () => {
      const other = cart?.restaurant && cart.restaurant.id !== restaurant.id ? cart.restaurant : null;
      if (!cart || !other) return post(dishId);

      // one restaurant per cart. A group order can't move, so there the API explains why it's refused
      const { group } = await api<{ group: object | null }>("/groups/mine").catch(() => ({ group: null }));
      if (group || cart.items.some((item) => item.addedByFriend)) return post(dishId);
      if (!window.confirm(`Your cart has dishes from ${other.name}. Empty it and order from ${restaurant.name}?`)) return { cart };
      for (const item of cart.items) await api(`/cart/items/${item.id}`, "DELETE");
      return post(dishId);
    });
  }

  const setQty = (itemId: string, qty: number) =>
    change(() => (qty > 0 ? api(`/cart/items/${itemId}`, "PUT", { qty }) : api(`/cart/items/${itemId}`, "DELETE")));

  function askGenie(text: string) {
    const busyChat = chat.status === "submitted" || chat.status === "streaming";
    if (!busyChat && text.trim()) chat.sendMessage({ text });
    router.push("/genie");
  }

  return (
    <AppContext
      value={{
        profile,
        setProfile,
        cart,
        cartFailed,
        busy,
        loadCart,
        addDish,
        setQty,
        orders,
        groupNews,
        chat,
        askGenie,
        notice,
        setNotice,
      }}
    >
      <CartWatcher chat={chat} loadCart={loadCart} />
      {children}
    </AppContext>
  );
}

// Loads the cart again whenever Genie changed it, on any page.
function CartWatcher({ chat, loadCart }: { chat: Chat<UIMessage>; loadCart: () => Promise<void> }) {
  const { messages } = useChat({ chat });
  const finished = messages
    .flatMap((message) => message.parts)
    .filter((part) => isToolUIPart(part) && part.state === "output-available" && CART_TOOLS.includes(getToolName(part)))
    .length;
  useEffect(() => {
    if (finished > 0) loadCart();
  }, [finished, loadCart]);
  return null;
}
