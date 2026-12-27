import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { config } from "../config.js";
import { CITY_CENTRES, DEMO_EMAILS } from "../constants.js";
import { prisma } from "../db.js";
import { AppError } from "../errors.js";
import { Prisma } from "../generated/prisma/client.js";
import type { EvalTokenInput, LoginInput, SignupInput } from "../schemas.js";
import { resetCart } from "./cartService.js";

const tokenPayloadSchema = z.object({ sub: z.string() });

function createToken(userId: string) {
  return jwt.sign({}, config.JWT_SECRET, { subject: userId, expiresIn: "7d" });
}

export async function signup(input: SignupInput) {
  const { password, location, ...profile } = input;
  const { lat, lng } = location ?? CITY_CENTRES[input.city];
  const passwordHash = await bcrypt.hash(password, 10);

  try {
    const user = await prisma.user.create({ data: { ...profile, lat, lng, passwordHash } });
    return { token: createToken(user.id), user };
  } catch (err) {
    // P2002 = unique constraint failed, which can only be the email
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError(409, "Email is already registered");
    }
    throw err;
  }
}

export async function login(input: LoginInput) {
  const found = await prisma.user.findUnique({
    where: { email: input.email },
    omit: { passwordHash: false },
  });
  // same message for both, so nobody can check which emails exist
  if (!found || !(await bcrypt.compare(input.password, found.passwordHash))) {
    throw new AppError(401, "Wrong email or password");
  }
  if ((DEMO_EMAILS as readonly string[]).includes(found.email)) await resetCart(found.id);
  const { passwordHash, ...user } = found;
  return { token: createToken(user.id), user };
}

// new user for the contest's automated tests
export async function createEvalToken(input: EvalTokenInput) {
  const { token } = await signup({
    email: `eval-${randomUUID()}@example.com`,
    password: randomUUID(),
    name: "Eval User",
    address: `City centre, ${input.city}`,
    city: input.city,
    diet: input.diet,
    allergens: input.allergens,
    defaultBudget: input.budget,
  });
  return { token };
}

// used for both REST and MCP
export async function getUserFromToken(token: string) {
  let userId: string;
  try {
    const payload = jwt.verify(token, config.JWT_SECRET, { algorithms: ["HS256"] });
    userId = tokenPayloadSchema.parse(payload).sub;
  } catch {
    throw new AppError(401, "Invalid or expired token");
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(401, "Invalid or expired token");
  return user;
}

export type AuthUser = Awaited<ReturnType<typeof getUserFromToken>>;
