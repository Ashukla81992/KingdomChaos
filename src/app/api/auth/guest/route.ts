import { attachSessionCookie, makeSessionToken } from '@/server/auth';
import { error, json, readJson, withServerErrors } from '@/server/http';
import { track } from '@/server/metrics';
import { getStore, googleUsernameCandidates, GUEST_PASS_HASH } from '@/server/store';

/** Play without an account: pick a name (or get one) and this browser is signed in as a guest. */
export const POST = withServerErrors(async (req: Request) => {
  const body = await readJson<{ name?: unknown }>(req);
  const asked = typeof body?.name === 'string' ? body.name.trim() : '';
  const [first, ...numbered] = googleUsernameCandidates(asked || 'Guest');
  // A plain "Guest" would be the same for everybody, so it always gets a number.
  for (const username of asked ? [first, ...numbered] : numbered) {
    try {
      const account = await getStore().createAccount(username, GUEST_PASS_HASH);
      await track('guest_joined');
      return attachSessionCookie(json({ account: { id: account.id, username: account.username } }, 201), makeSessionToken(account));
    } catch (e) {
      if ((e as { code?: string }).code !== 'USERNAME_TAKEN') throw e;
    }
  }
  return error('That name is taken. Try another one.', 409);
});
