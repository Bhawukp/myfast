import "server-only";
import { connection } from "next/server";

/** The time this request is being rendered at. Opts the caller out of prerendering. */
export async function requestTime() {
  await connection();
  return Date.now();
}
