import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { orderParamsSchema, placeOrderSchema } from "../schemas.js";
import { previewOrder } from "../services/confirmationService.js";
import { cancelOrder, placeOrder, trackOrder } from "../services/orderService.js";

export const ordersRouter = Router();

ordersRouter.use(requireAuth);

ordersRouter.post("/preview", async (req, res) => {
  res.json({ preview: await previewOrder(req.user!) });
});

ordersRouter.post("/", async (req, res) => {
  const input = placeOrderSchema.parse(req.body);
  res.status(201).json({ order: await placeOrder(req.user!, input) });
});

ordersRouter.get("/:orderId", async (req, res) => {
  const { orderId } = orderParamsSchema.parse(req.params);
  res.json({ order: await trackOrder(req.user!, orderId) });
});

ordersRouter.post("/:orderId/cancel", async (req, res) => {
  const { orderId } = orderParamsSchema.parse(req.params);
  res.json({ order: await cancelOrder(req.user!, orderId) });
});
