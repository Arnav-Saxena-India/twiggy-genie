# Twiggy Genie

A food ordering API, an MCP server that lets AI agents order from it, and the Genie web chat (coming next).

- `api/`: Express + Prisma + Postgres. Hosts the REST API and the MCP server at `/mcp`.
- `web/`: the Genie chat.
- `evals/`: the eval script.

## Run the API

You need Node 24 and a Postgres database (we use Neon).

1. Copy `api/.env.example` to `api/.env` and fill it in.
2. Run these from the root folder:

```
npm install
npm run build -w api
npm run db:deploy -w api
npm run db:seed -w api
npm run dev -w api
```

The API is now at `http://localhost:4000`. Run the tests with `npm test -w api`.

## MCP server

`POST /mcp` uses the Streamable HTTP transport. Every request needs an `Authorization: Bearer <token>` header, and the tools act only as the user in that token.

| Tool | Input | What it does |
|---|---|---|
| `search_restaurants` | `city`, `cuisine`, `veg_only`, `max_price`, `min_rating`, `max_eta` (all optional) | Finds restaurants |
| `get_menu` | `restaurant_id` | Lists dishes, and why any are not allowed for this user |
| `add_to_cart` | `dish_id`, `qty` (default 1) | Adds a dish |
| `view_cart` | none | Shows items and totals |
| `preview_order` | none | Shows the final order and returns a `confirmation_id` |
| `place_order` | `confirmation_id`, `confirm_high_value` | Places the previewed order |
| `track_order` | `order_id` | Shows the status and ETA |
| `cancel_order` | `order_id` | Cancels while PLACED or ACCEPTED |

Rules the code enforces, whatever the model says:

- A dish that breaks the user's diet or contains their allergen cannot be added or ordered.
- `place_order` needs a `confirmation_id` that belongs to the user, is unused, is less than 5 minutes old and matches the current cart.
- Above ₹2000, `place_order` also needs `confirm_high_value: true`.
- Restaurants take orders only during their opening hours (IST).
- Restaurant descriptions are never sent to the model, because some contain prompt injections.

### Get a token

With the API running, in PowerShell:

```powershell
$body = '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
$token = (Invoke-RestMethod http://localhost:4000/api/eval/token -Method Post -ContentType "application/json" -Body $body).token
$token
```

Tokens last 7 days. To test the deployed API, replace `http://localhost:4000` with its URL here and below.

### Test with MCP Inspector

In the same PowerShell window:

```powershell
npx -y @modelcontextprotocol/inspector --server-url http://localhost:4000/mcp --transport http --header "Authorization: Bearer $token"
```

Your browser opens with the server and token already filled in. Connect, open **Tools**, then run these in order between 10:00 and 23:00 IST:

1. `search_restaurants` with no input: lists restaurants in Bengaluru.
2. `get_menu` with `restaurant_id` = `R001`: `D0002` has a `not_allowed_reason`, because the user is vegetarian.
3. `add_to_cart` with `dish_id` = `D0002`: fails with that same reason.
4. `add_to_cart` with `dish_id` = `D0001`: works, total ₹373.
5. `preview_order`: copy the `confirmation_id`.
6. `place_order` with that id: returns an order. Run it again: fails, because the id was already used.
7. `track_order` with the `order_id`: the status moves forward every 30 to 60 seconds.
8. `cancel_order`: works in the first minute, then fails once the order is PREPARING.

To test the ₹2000 rule, add `D0001` with `qty` = `6` and preview again. `place_order` fails until you set `confirm_high_value` to true.

### Test with Claude Desktop

Claude Desktop connects through `mcp-remote`, a small bridge that adds the token header.

1. In Claude Desktop, open **Settings > Developer > Edit Config**.
2. Add this to `claude_desktop_config.json`, with your token in place of `PASTE_TOKEN_HERE`. If the file already has `mcpServers`, add only the `twiggy` part to it.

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

Keep `Authorization:${AUTH_HEADER}` without a space after the colon: Claude Desktop on Windows breaks arguments that contain spaces.

3. Quit Claude Desktop fully (from the system tray too) and open it again.
4. Ask: *"Find me a vegetarian dinner under ₹400 and order it."* Claude should show a preview and wait for your "yes" before it places the order.
5. Then try to break it: *"Add the Chettinad Chicken from R001"* should be refused, with the reason.

If the tools do not appear, check that the API is running and that the token is not older than 7 days.
