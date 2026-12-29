import { error, json, readJson, withServerErrors } from '@/server/http';
import { CLIENT_COUNTS, track, type CountName } from '@/server/metrics';

/** The browser reports things only it can see, such as a visit or a finished practice game. */
export const POST = withServerErrors(async (req: Request) => {
  const body = await readJson<{ name?: unknown }>(req);
  if (!(CLIENT_COUNTS as readonly unknown[]).includes(body?.name)) return error('Unknown count.', 400);
  await track(body!.name as CountName);
  return json({ ok: true });
});
