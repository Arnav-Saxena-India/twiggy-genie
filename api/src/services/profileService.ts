import { CITY_CENTRES } from "../constants.js";
import { prisma } from "../db.js";
import type { UpdateProfileInput } from "../schemas.js";

export async function updateProfile(userId: string, input: UpdateProfileInput) {
  const { location, ...profile } = input;
  // new city but no exact location: use the city centre
  const newLocation = location ?? (input.city ? CITY_CENTRES[input.city] : {});
  return prisma.user.update({ where: { id: userId }, data: { ...profile, ...newLocation } });
}
