import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { placeOrderSchema } from "../schemas.js";
import { previewOrder } from "../services/confirmationService.js";
import { placeOrder } from "../services/orderService.js";

export const ordersRouter = Router();

ordersRouter.use(requireAuth);

ordersRouter.post("/preview", async (req, res) => {
  res.json({ preview: await previewOrder(req.user!) });
});

ordersRouter.post("/", async (req, res) => {
  const input = placeOrderSchema.parse(req.body);
  res.status(201).json({ order: await placeOrder(req.user!, input) });
});
