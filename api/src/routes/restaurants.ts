import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { menuParamsSchema, searchSchema } from "../schemas.js";
import { getMenu, searchRestaurants } from "../services/restaurantService.js";

export const restaurantsRouter = Router();

restaurantsRouter.use(requireAuth);

restaurantsRouter.get("/", async (req, res) => {
  const filters = searchSchema.parse(req.query);
  res.json({ restaurants: await searchRestaurants(req.user!, filters) });
});

restaurantsRouter.get("/:restaurantId/menu", async (req, res) => {
  const { restaurantId } = menuParamsSchema.parse(req.params);
  res.json({ restaurant: await getMenu(restaurantId) });
});
