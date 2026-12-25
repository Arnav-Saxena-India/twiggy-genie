import { Router } from "express";
import { loginSchema, signupSchema } from "../schemas.js";
import { login, signup } from "../services/authService.js";

export const authRouter = Router();

authRouter.post("/signup", async (req, res) => {
  const input = signupSchema.parse(req.body);
  res.status(201).json(await signup(input));
});

authRouter.post("/login", async (req, res) => {
  const input = loginSchema.parse(req.body);
  res.json(await login(input));
});
