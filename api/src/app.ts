import express from "express";
import { errorHandler } from "./errors.js";
import { authRouter } from "./routes/auth.js";
import { cartRouter } from "./routes/cart.js";
import { evalRouter } from "./routes/eval.js";
import { mcpRouter } from "./routes/mcp.js";
import { meRouter } from "./routes/me.js";
import { ordersRouter } from "./routes/orders.js";
import { restaurantsRouter } from "./routes/restaurants.js";

export const app = express();

app.use(express.json());

// Does not touch the database: Render calls this often, which would stop Neon from sleeping.
app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/api/auth", authRouter);
app.use("/api/me", meRouter);
app.use("/api/eval", evalRouter);
app.use("/api/restaurants", restaurantsRouter);
app.use("/api/cart", cartRouter);
app.use("/api/orders", ordersRouter);
app.use("/mcp", mcpRouter);

app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});
app.use(errorHandler);
