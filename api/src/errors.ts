import type { ErrorRequestHandler } from "express";
import { z, ZodError } from "zod";

// An error whose message is safe to show to the caller.
export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// Express knows this is an error handler because it has four parameters.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({ error: z.prettifyError(err) });
    return;
  }
  if (err instanceof AppError) {
    // HTTP requires a 401 to say which kind of login is expected.
    if (err.status === 401) res.set("WWW-Authenticate", "Bearer");
    res.status(err.status).json({ error: err.message });
    return;
  }
  // express.json() sets a 4xx status when the body is broken JSON or too large.
  if (err.status >= 400 && err.status < 500) {
    res.status(err.status).json({ error: "Invalid request body" });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
};
