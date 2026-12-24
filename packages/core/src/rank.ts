import { generateKeyBetween } from "fractional-indexing";

export function rankBetween(before: string | null, after: string | null): string {
  return generateKeyBetween(before, after);
}
