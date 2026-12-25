import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { updateProfileSchema } from "../schemas.js";
import { updateProfile } from "../services/profileService.js";

export const meRouter = Router();

meRouter.use(requireAuth);

meRouter.get("/", (req, res) => {
  res.json({ user: req.user });
});

meRouter.put("/", async (req, res) => {
  const input = updateProfileSchema.parse(req.body);
  // requireAuth ran first, so req.user is always set here.
  res.json({ user: await updateProfile(req.user!.id, input) });
});
