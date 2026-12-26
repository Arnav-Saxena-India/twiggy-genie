import type { ErrorRequestHandler } from "express";
import { z, ZodError } from "zod";

// for errors that are safe to show to the user
export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// Express needs all 4 params to treat this as an error handler
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({ error: z.prettifyError(err) });
    return;
  }
  if (err instanceof AppError) {
    // required by the HTTP spec for a 401
    if (err.status === 401) res.set("WWW-Authenticate", "Bearer");
    res.status(err.status).json({ error: err.message });
    return;
  }
  // broken JSON or body too large, from express.json()
  if (err.status >= 400 && err.status < 500) {
    res.status(err.status).json({ error: "Invalid request body" });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
};
