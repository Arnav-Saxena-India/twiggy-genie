import { CITY_CENTRES } from "../constants.js";
import { prisma } from "../db.js";
import type { UpdateProfileInput } from "../schemas.js";

// Fields that are not sent stay unchanged.
export async function updateProfile(userId: string, input: UpdateProfileInput) {
  const { location, ...profile } = input;
  // A new city without an exact location moves the user to that city's centre.
  const newLocation = location ?? (input.city ? CITY_CENTRES[input.city] : {});
  return prisma.user.update({ where: { id: userId }, data: { ...profile, ...newLocation } });
}
