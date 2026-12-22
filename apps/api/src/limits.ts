import { z } from 'zod';

// Size caps for everything the API accepts. Generous for real use, small enough that one
// request cannot balloon memory or fill the database with junk.
export const short = z.string().trim().min(1).max(200);
export const optionalShort = z.string().trim().max(200).nullish();
export const note = z.string().max(10_000).nullish();
export const longText = z.string().max(100_000);
export const list = <T extends z.ZodTypeAny>(item: T, max = 200) => z.array(item).max(max);
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// Links get opened from the UI, so only http and https are accepted, never javascript: or data:.
export const webUrl = z
  .string()
  .max(2_000)
  .url()
  .refine((u) => /^https?:$/.test(new URL(u).protocol), 'Only http and https links are allowed');
