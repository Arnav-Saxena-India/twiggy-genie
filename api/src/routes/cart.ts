import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { addToCartSchema, cartItemParamsSchema, updateQtySchema } from "../schemas.js";
import { addToCart, removeItem, updateQty, viewCart } from "../services/cartService.js";

export const cartRouter = Router();

cartRouter.use(requireAuth);

cartRouter.get("/", async (req, res) => {
  res.json({ cart: await viewCart(req.user!) });
});

cartRouter.post("/items", async (req, res) => {
  const { dishId, qty } = addToCartSchema.parse(req.body);
  res.json({ cart: await addToCart(req.user!, dishId, qty) });
});

cartRouter.put("/items/:itemId", async (req, res) => {
  const { itemId } = cartItemParamsSchema.parse(req.params);
  const { qty } = updateQtySchema.parse(req.body);
  res.json({ cart: await updateQty(req.user!, itemId, qty) });
});

cartRouter.delete("/items/:itemId", async (req, res) => {
  const { itemId } = cartItemParamsSchema.parse(req.params);
  res.json({ cart: await removeItem(req.user!, itemId) });
});
