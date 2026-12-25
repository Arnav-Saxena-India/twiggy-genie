import type { RequestHandler } from "express";
import { AppError } from "../errors.js";
import { type AuthUser, getUserFromToken } from "../services/authService.js";

// Tells TypeScript that requests can carry a user.
declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const [scheme, token] = (req.headers.authorization ?? "").split(" ");
  if (scheme.toLowerCase() !== "bearer" || !token) {
    throw new AppError(401, "Missing bearer token");
  }
  req.user = await getUserFromToken(token);
  next();
};
