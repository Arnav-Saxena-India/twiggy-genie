import { AppError } from "../errors.js";
import type { OrderStatus } from "../generated/prisma/client.js";

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ["ACCEPTED", "CANCELLED"],
  ACCEPTED: ["PREPARING", "CANCELLED"],
  PREPARING: ["OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

// The Order column that records when each status began.
export const TIMESTAMP_COLUMN = {
  PLACED: "placedAt",
  ACCEPTED: "acceptedAt",
  PREPARING: "preparingAt",
  OUT_FOR_DELIVERY: "outForDeliveryAt",
  DELIVERED: "deliveredAt",
  CANCELLED: "cancelledAt",
} as const;

export function assertTransition(from: OrderStatus, to: OrderStatus) {
  if (!ALLOWED_TRANSITIONS[from].includes(to)) {
    throw new AppError(409, `An order that is ${from} cannot become ${to}`);
  }
}
