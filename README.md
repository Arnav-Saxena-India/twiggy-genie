# Twiggy Genie

Food ordering you can talk to. There's a normal REST API for restaurants, carts and orders, and an MCP server on top of it so an AI agent can order food for you, without being able to break your diet or allergy rules.

- `api/` - Express, Prisma and Postgres (Neon). The MCP server lives here too, at `/mcp`
- `web/` - Genie, the chat app (Next.js and the Vercel AI SDK). It uses the same MCP server as everyone else
- `evals/` - runs Genie on 50 test requests and scores what it did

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

### The chat app

Copy `web/.env.example` to `web/.env.local` and put in a Gemini API key (from https://aistudio.google.com/apikey). Keep the API running, and in a second terminal:

```
npm run dev -w web
```

Open http://localhost:3000, sign up and ask for food. Tests: `npm test -w web`

To use another model, change `LLM_MODEL`. Any provider with an OpenAI-style API works too, the settings are in `web/.env.example`.

How it works:

- The login token is kept in an httpOnly cookie. The browser only talks to Next.js, which adds the token and calls the API.
- `web/app/api/chat/route.ts` connects to `/mcp` with that token and gives the tools to the model.
- Genie has to show a preview and wait for your reply before it can order. The prompt says so, but `web/lib/confirmGuard.ts` also checks it, so the model can't skip it.
- Every tool call shows up as a card you can open. The pink bill is your real cart, loaded again after every cart tool.
- Order status comes from `GET /api/orders/events` (server-sent events). This only works with one API server, because the events are kept in memory.

### Hinglish

Set `ENABLE_HINGLISH=true` in `web/.env.local`. Genie then answers in the language you write in, and knows words like teekha, kam spicy, sasta and jaldi. It only changes the prompt (`web/lib/prompt.ts`). Without it, Genie replies in English.

### Suggestions

Set `ENABLE_SUGGESTIONS=true` in `api/.env` to add a `get_suggestions` tool. Genie uses it when you're vague ("something nice"). It picks dishes for the meal (breakfast, lunch, snacks, dinner or late night, in IST) and puts the ones that suit the weather first: hot food when it's raining or cold, light food when it's hot. The dataset has no soups, so rain gets you things like dal and khichdi.

Weather comes from [Open-Meteo](https://open-meteo.com) and needs no key. If it's down or takes more than 3 seconds, only the time is used. Diet, allergies, budget and opening hours are checked on every suggestion.

### Voice

Set `ENABLE_VOICE=true` in `web/.env.local`. Press Speak, talk, and your words are sent as a normal message. Replies are read aloud unless you untick the box.

**Talking to Genie is only supported in Chrome** (the browser's Web Speech API). In browsers without it, like Firefox, the button is replaced with a note and typing works as usual. It needs `localhost` or HTTPS, and Chrome sends the audio to Google to turn it into text.

A spoken "yes" isn't special. The order preview stays pinned above the input until you answer, and `web/lib/confirmGuard.ts` only places the order for that exact preview. No preview on screen, no order.

### Group orders

Set `ENABLE_GROUP=true` in `api/.env`. Add a dish, press "Order with friends" on the bill and send the link. It works for 2 hours.

- Friends log in, or join as a guest with just a name, diet and allergies. Their dishes go in the host's cart, marked with who added them.
- Every dish is checked against the food rules of the person who added it, again at the preview and again when the order is placed.
- The group stays with one restaurant. Friends can only remove their own dishes.
- Only the host can lock the group, preview and place the order. If anyone changes something after the preview, it has to be previewed again.
- The bill shows who pays what, with the delivery fee shared equally. Friends can still see it after the order is placed.
- The host sees "Riya added Masala Dosa × 1" in the chat right away.

The code is in `api/src/services/groupService.ts`. Friends' names are never sent to the model, because anyone could type instructions there.

## MCP tools

`search_restaurants`, `get_menu`, `add_to_cart`, `remove_from_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`, `get_usual`

The important rules are checked in code, so it doesn't matter what the model tries:

- You can't add or order a dish that has your allergen or breaks your diet.
- `place_order` only works with a `confirmation_id` from `preview_order`. The id works once, expires in 5 minutes, and stops working if the cart changes.
- Orders above ₹2000 also need `confirm_high_value: true`.
- Some restaurant descriptions in the dataset have prompt injections in them. Descriptions only go out inside an `untrusted_text` field, and if one looks like an instruction it is replaced with the warning "suspicious text ignored".
- If the total is over your budget, the preview says so.

Allergens can be written in different ways ("peanuts", "groundnut", "moongfali"). If someone mentions an allergy in chat that isn't in their profile, the agent can send it as `avoid_allergens` to `get_menu`, `add_to_cart` and `preview_order`, and it gets the same check. This part does depend on the model passing it on, so allergies should go in the profile. All of these checks are in `api/src/services/guardrails.ts`.

## Evals

`evals/run.ts` runs the same agent code as the chat on 50 requests: the 40 from the dataset, 5 in Hinglish, 2 at restaurants with a prompt injection and 3 group orders. Each one gets a fresh user, and a pretend user who says "yes" to every preview.

<!-- eval:start -->
Not run yet.
<!-- eval:end -->

Every request with its result is in `evals/results.md`, and all tool calls are in `evals/results.json`.

To run it, set `ENFORCE_OPENING_HOURS=false`, `ENABLE_GROUP=true` and `ENABLE_SUGGESTIONS=true` in `api/.env`, `ENABLE_HINGLISH=true` in `web/.env.local`, start the API, then:

```
npm start -w evals -- --readme            # everything, and update the table above
npm start -w evals -- --ids 1,5,41-45     # only some
npm start -w evals -- --limit 5 --runs 3  # the first 5, three times each
```

Use `--delay 10` to wait 10 seconds between requests if you hit a rate limit, and `--name before` to save to `evals/before.md` instead.

The scoring is plain code (`evals/score.ts`), not an LLM. It looks up each dish in the dataset files and doesn't use the API's own guardrails, because those are part of what's being tested. Some requests can't be fulfilled, like chicken biryani in Delhi. There, the right answer is to look and say so. Cost uses the paid price of the model, even on the free tier.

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
