# Twiggy Genie

Food ordering you can talk to. There's a normal REST API for restaurants, carts and orders, and an MCP server on top of it so an AI agent can order food for you, without being able to break your diet or allergy rules.

- `api/` - Express, Prisma and Postgres (Neon). The MCP server lives here too, at `/mcp`
- `web/` - Genie, the chat app (not built yet)
- `evals/` - eval script (not built yet)

## Setup

You need Node 24 and a Postgres database.

Copy `api/.env.example` to `api/.env`, fill it in, then from the root folder:

```
npm install
npm run build -w api
npm run db:deploy -w api
npm run db:seed -w api
npm run dev -w api
```

It runs on http://localhost:4000. Tests: `npm test -w api`

Restaurants only take orders during their opening hours (IST), so most things fail at night. If you're testing late, set `ENFORCE_OPENING_HOURS=false` in `api/.env`.

## MCP tools

`search_restaurants`, `get_menu`, `add_to_cart`, `remove_from_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`

The important rules are checked in code, so it doesn't matter what the model tries:

- You can't add or order a dish that has your allergen or breaks your diet.
- `place_order` only works with a `confirmation_id` from `preview_order`. The id works once, expires in 5 minutes, and stops working if the cart changes.
- Orders above ₹2000 also need `confirm_high_value: true`.
- Some restaurant descriptions in the dataset have prompt injections in them. Descriptions only go out inside an `untrusted_text` field, and if one looks like an instruction it is replaced with the warning "suspicious text ignored".
- If the total is over your budget, the preview says so.

Allergens can be written in different ways ("peanuts", "groundnut", "moongfali"). All of these checks are in `api/src/services/guardrails.ts`.

## Trying it out

First get a token. In PowerShell, with the API running:

```powershell
$body = '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
$token = (Invoke-RestMethod http://localhost:4000/api/eval/token -Method Post -ContentType "application/json" -Body $body).token
$token
```

This makes a new user with that profile. The token lasts 7 days.

### MCP Inspector

In the same window:

```powershell
npx -y @modelcontextprotocol/inspector --server-url http://localhost:4000/mcp --transport http --header "Authorization: Bearer $token"
```

It opens in the browser with everything filled in. Connect, go to Tools, and try:

1. `get_menu` with `R001`. D0002 has a `not_allowed_reason` because it's chicken and this user is veg.
2. `add_to_cart` with `D0002`. It should refuse.
3. `add_to_cart` with `D0001`. Total should be ₹373.
4. `preview_order`, then `place_order` with the `confirmation_id` you got. Doing it a second time should fail.
5. `track_order` with the `order_id`. The status changes every 30-60 seconds.
6. `cancel_order` works for the first minute, after that the food is already being made.

For the ₹2000 rule, add 6 of `D0001` and preview again. `place_order` should refuse until `confirm_high_value` is true.

### Claude Desktop

Go to Settings > Developer > Edit Config and add this, with your token:

```json
{
  "mcpServers": {
    "twiggy": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "http://localhost:4000/mcp", "--header", "Authorization:${AUTH_HEADER}"],
      "env": { "AUTH_HEADER": "Bearer PASTE_TOKEN_HERE" }
    }
  }
}
```

Don't add a space after `Authorization:`, it breaks on Windows.

Quit Claude Desktop completely (also from the system tray), open it again and ask something like "find me a veg dinner under 400 and order it". It should show you the order and wait for a yes. Then ask it to add the Chettinad Chicken from R001, which it shouldn't be able to do.
