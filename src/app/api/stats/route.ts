import { createHash, timingSafeEqual } from 'node:crypto';
import { error, json, withServerErrors } from '@/server/http';
import { dayOf } from '@/server/metrics';
import { getStore } from '@/server/store';

const digest = (v: string) => createHash('sha256').update(v).digest();

/** Daily totals for the owner. Needs `Authorization: Bearer $STATS_KEY`, URL-encoded because headers only carry plain characters. */
export const GET = withServerErrors(async (req: Request) => {
  const key = process.env.STATS_KEY;
  if (!key) return error('Set STATS_KEY on the server to see the numbers.', 503);
  const given = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  if (!timingSafeEqual(digest(given), digest(encodeURIComponent(key)))) return error('That key is not right.', 401);
  return json({ rows: await getStore().counts(dayOf(Date.now() - 29 * 24 * 60 * 60 * 1000)) });
});
