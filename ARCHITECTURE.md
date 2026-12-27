# Architecture

```mermaid
flowchart TD
  Browser["Browser: chat, bill, order tracker"]
  subgraph web["web/ (Next.js on Vercel)"]
    Proxy["Backend route: adds the token from the cookie"]
    Agent["Genie agent: AI SDK, prompt, guards"]
  end
  LLM["Gemini"]
  Other["Other agents: Claude Desktop, MCP Inspector"]
  subgraph api["api/ (one Express server on Render)"]
    REST["REST routes"]
    MCP["MCP server at /mcp"]
    Services["Service layer: cart, orders, groups, guardrails"]
    Sim["Simulator: every 5 seconds"]
    Events["Order events, in memory"]
    SSE["SSE stream"]
  end
  DB[("Postgres on Neon")]
  Weather["Open-Meteo"]

  Browser -->|chat| Agent
  Browser -->|cart, profile, groups| Proxy
  Agent <--> LLM
  Agent -->|bearer token| MCP
  Other -->|bearer token| MCP
  Proxy --> REST
  REST --> Services
  MCP --> Services
  Sim --> Services
  Services --> DB
  Services --> Weather
  Services --> Events
  Events --> SSE
  SSE -->|status changes, group news| Proxy
```

REST routes and MCP tools are thin. They check the input with Zod, call a service and return the result. All rules live in the services, so there's no way around them.

Genie has no special access. It connects to `/mcp` with the user's token, just like Claude Desktop would.

## Data model

| Table | What it holds | Worth knowing |
|---|---|---|
| `User` | Login, address, diet, allergens, budget | |
| `Restaurant`, `Dish` | The dataset | Keeps the dataset ids (`R001`, `D0001`) |
| `Cart` | One per user | `userId` is unique. `restaurantId` keeps it to one restaurant |
| `CartItem` | Dish, quantity, who added it | `addedByUserId` is a friend in a group order |
| `Confirmation` | Hash of the previewed cart, total, expiry | Works once |
| `Order`, `OrderItem` | Placed orders | Saves the price at that moment, and a time for every status |
| `GroupSession` | Share code, expiry, status, restaurant | Friends' dishes go in the host's normal cart |

The schema is in `api/prisma/schema.prisma`.

## Confirming an order

```mermaid
sequenceDiagram
  actor User
  participant Genie
  participant API as MCP + services
  participant DB as Postgres

  User->>Genie: order a masala dosa
  Genie->>API: add_to_cart
  API->>API: check opening hours, allergens, diet
  Genie->>API: preview_order
  API->>DB: save confirmation (cart hash, 5 minutes)
  API-->>Genie: items, total, ETA, confirmation_id
  Genie-->>User: preview pinned on screen, "Shall I place it?"
  User->>Genie: yes
  Genie->>API: place_order (confirmation_id)
  API->>DB: lock the cart, check everything again
  API->>DB: create order, empty cart, mark id as used
  API-->>User: order placed, live status starts
```

`place_order` refuses if:

- the id is unknown, used, expired or belongs to someone else
- the cart is not the one that was previewed. The hash covers dishes, quantities, prices and who added them
- a dish is no longer allowed, or the restaurant closed
- the total is above ₹2000 and `confirm_high_value` is not true

The cart row is locked during all of this, so two requests at once can't use the same id twice.

**Why does the confirmation id live in code?** If "ask before ordering" were only in the prompt, one bad reply or one injected sentence could place an order. With the id, there is simply nothing to call: no preview, no id, no order. And because it's tied to a hash of the cart, a yes to one bill can't be used for a different one.

The API can't know whether a person really said yes, only that a preview happened. So the chat adds its own check in `web/lib/confirmGuard.ts`: the user must have sent a message after the preview, and only the preview on their screen can be ordered. Above ₹2000 it needs two messages. Other agents, like Claude Desktop, don't have this extra check. They get clear instructions and a hint that `place_order` needs approval, but it's up to them to ask.

## When Genie asks and when it acts

| Situation | What it does | Decided by |
|---|---|---|
| A missing detail would change the order ("something nice") | Asks one short question | Prompt |
| Enough to go on ("something spicy under 300") | Picks a dish and says which | Prompt |
| Placing an order | Always shows the preview and waits | Code: the API and `confirmGuard.ts` |
| Above ₹2000 | Asks a second time | Code: the API and `confirmGuard.ts` |
| Clearing the cart for another restaurant | Asks first | Code: `cartGuard.ts` |

The rule behind it: a wrong guess about a dish is cheap, because the user sees it in the preview. A wrong order costs money, so that decision is never left to the model.

Two smaller things also moved from the prompt into code after the model got them wrong. `priceLimit.ts` takes the delivery fee off a price limit, and `language.ts` picks English or Hinglish. The model is told the answer instead of having to work it out.

## Guardrails

All in `api/src/services/guardrails.ts`, called by the services.

| Rule | How |
|---|---|
| Allergens | Names are normalised first ("moongfali", "groundnut" and "Peanuts" are all `peanut`), then compared with the dish. Unknown names are rejected, not ignored |
| Diet | Uses `veg_type` and `jain_friendly` from the database, never what the model says |
| City | The restaurant must be in the city the food goes to, checked in `cartService.ts`. In a group order that's the host's city |
| When | On add, on preview and on place, because profiles and dishes can change in between |
| Above ₹2000 | Needs `confirm_high_value` |
| Budget | A warning in the preview, not a block |
| Prompt injection | Restaurant descriptions only go out in `untrusted_text`, and are dropped if they look like instructions |
| Group orders | Each dish is checked against the person who added it. Friends' names are never sent to the model |

**Why in code and not in the prompt?** A prompt is a request, and the model can ignore it, misunderstand it or be talked out of it by text in the data. For an allergy that's not good enough. The prompt makes Genie pleasant to use, the code makes it safe. It also means any other agent gets the same rules, and that they can be tested without an LLM.

The injection filter is a word list, so someone could word around it. That's fine, because the other rules don't depend on it. Tricked or not, the model can't order an unsafe dish or change the delivery address, because there's no tool for that.

## Trade-offs

**Postgres, not MongoDB.** The data is relational: carts have items, items have dishes, dishes have restaurants. Placing an order changes four tables and must happen completely or not at all, which is one normal transaction in Postgres. Locking the cart row and unique constraints do a lot of the work too. MongoDB would be easier if dishes had very different fields, but here they all look the same.

**One server for the API and MCP.** Both call the same service functions directly, so the rules can't drift apart, and there's only one thing to deploy. The downside is that they scale and crash together. The MCP side keeps nothing in memory between requests, so it could be split off later.

**Simulator.** Every 5 seconds it looks at active orders and works out from the saved times which status they should have. So it can restart, or sleep on Render's free plan, and still catch up. A timer per order would be lost on a restart. Every change only goes through if the status is still what we expected, so a cancel and the simulator can't both win. It's much faster than real life, to make demos short.

**Live updates with SSE, not WebSockets.** Updates only go one way, and browsers reconnect by themselves. The events are kept in memory, so this only works with one API server. With more, it would need Postgres `LISTEN/NOTIFY` or Redis.

**Token in a cookie.** The browser never sees the token, so a script on the page can't steal it. The cost is that every request goes through Next.js first.

## Known limits

- Tokens last 7 days and can't be cancelled early.
- There's no rate limit on login, signup or test tokens.
- Signup doesn't check that the email is real.
- An allergy that's only mentioned in chat is checked only if the model passes it on. Allergies in the profile are always checked.
- Chats aren't saved, so a page refresh clears them. The cart and orders stay.
