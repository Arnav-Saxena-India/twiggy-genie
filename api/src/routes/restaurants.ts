import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { searchSchema } from "../schemas.js";
import { searchRestaurants } from "../services/restaurantService.js";

export const restaurantsRouter = Router();

restaurantsRouter.use(requireAuth);

restaurantsRouter.get("/", async (req, res) => {
  const filters = searchSchema.parse(req.query);
  res.json({ restaurants: await searchRestaurants(req.user!, filters) });
});
