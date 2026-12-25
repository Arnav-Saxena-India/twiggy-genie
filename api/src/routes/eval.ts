import { Router } from "express";
import { evalTokenSchema } from "../schemas.js";
import { createEvalToken } from "../services/authService.js";

export const evalRouter = Router();

evalRouter.post("/token", async (req, res) => {
  const input = evalTokenSchema.parse(req.body);
  res.json(await createEvalToken(input));
});
