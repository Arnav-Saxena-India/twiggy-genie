import { z } from "zod";
import { CITY_CENTRES, type City } from "../constants.js";

const responseSchema = z.object({
  current: z.object({ apparent_temperature: z.number(), weather_code: z.number() }),
});

type Condition = "rain" | "cold" | "hot" | "mild";

export function getCondition(feelsLike: number, weatherCode: number): Condition {
  // codes from 51 up are drizzle, rain, snow and storms (see open-meteo.com/en/docs)
  if (weatherCode >= 51) return "rain";
  if (feelsLike <= 18) return "cold";
  if (feelsLike >= 32) return "hot";
  return "mild";
}

// Weather in the city right now, or null if Open-Meteo is down or slow.
export async function getWeather(city: City) {
  // only the city centre is sent, never the user's own location
  const { lat, lng } = CITY_CENTRES[city];
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=apparent_temperature,weather_code`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) throw new Error(`Open-Meteo returned ${res.status}`);
    const { current } = responseSchema.parse(await res.json());
    return {
      condition: getCondition(current.apparent_temperature, current.weather_code),
      feelsLike: current.apparent_temperature,
    };
  } catch (err) {
    console.error("Weather failed, using only the time:", err);
    return null;
  }
}
