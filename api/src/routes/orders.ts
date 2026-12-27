import { Router } from "express";
import type { OrderStatus } from "../generated/prisma/client.js";
import { requireAuth } from "../middleware/auth.js";
import { onGroupEvent, onOrderEvent } from "../orderEvents.js";
import { orderParamsSchema, placeOrderSchema } from "../schemas.js";
import { previewOrder } from "../services/confirmationService.js";
import { cancelOrder, getOrderHistory, getRecentOrders, placeOrder, trackOrder } from "../services/orderService.js";

export const ordersRouter = Router();

ordersRouter.use(requireAuth);

ordersRouter.get("/", async (req, res) => {
  res.json({ orders: await getOrderHistory(req.user!) });
});

ordersRouter.post("/preview", async (req, res) => {
  res.json({ preview: await previewOrder(req.user!) });
});

ordersRouter.post("/", async (req, res) => {
  const input = placeOrderSchema.parse(req.body);
  res.status(201).json({ order: await placeOrder(req.user!, input) });
});

// Live order status and group order news (server-sent events). Has to be above /:orderId or that route catches it.
ordersRouter.get("/events", async (req, res) => {
  const user = req.user!;
  // no-transform stops proxies from compressing it, which would delay the events
  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform" });
  res.flushHeaders();

  const send = (orderId: string, status: OrderStatus) =>
    res.write(`data: ${JSON.stringify({ orderId, status })}\n\n`);
  const stopListening = onOrderEvent((event) => {
    if (event.userId === user.id) send(event.orderId, event.status);
  });
  // named event, so the page can tell it apart from an order status
  const stopGroup = onGroupEvent(({ hostUserId, message }) => {
    if (hostUserId === user.id) res.write(`event: group\ndata: ${JSON.stringify({ message })}\n\n`);
  });
  // a comment line now and then, so proxies don't close a quiet connection
  const keepAlive = setInterval(() => res.write(": ping\n\n"), 25_000);
  res.on("close", () => {
    stopListening();
    stopGroup();
    clearInterval(keepAlive);
  });

  for (const order of await getRecentOrders(user)) send(order.id, order.status);
});

ordersRouter.get("/:orderId", async (req, res) => {
  const { orderId } = orderParamsSchema.parse(req.params);
  res.json({ order: await trackOrder(req.user!, orderId) });
});

ordersRouter.post("/:orderId/cancel", async (req, res) => {
  const { orderId } = orderParamsSchema.parse(req.params);
  res.json({ order: await cancelOrder(req.user!, orderId) });
});
