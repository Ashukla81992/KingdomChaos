import { createHmac } from 'node:crypto';
import { sessionSecret } from './auth';
import { getStore } from './store';

const WINDOW_MS = 15 * 60_000;
/** Sign-in attempts allowed per window. Attempts are counted before the password is checked, so a burst cannot slip through. */
export const SIGN_IN_LIMITS = {
  /** One name from one network: somebody guessing, or a player who forgot their password. A correct sign-in clears it. */
  nameAndNetwork: 10,
  /** One name from everywhere, so guessing from many networks is slow too. */
  name: 100,
  /** One network on many names. High, because a school or a phone company can share one address. */
  network: 200,
};

/** The visitor's address. Vercel sets these headers itself, so a visitor cannot fake them there. */
function network(req: Request): string {
  return req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown';
}

/** Names and addresses are stored only as a keyed hash. */
const keyOf = (...parts: string[]) => createHmac('sha256', sessionSecret()).update(parts.join('\n')).digest('base64url');
const pairKey = (req: Request, username: string) => keyOf('sign-in', username.toLowerCase(), network(req));

/** Count this attempt, and say whether the password may be checked. */
export async function signInAllowed(req: Request, username: string, now = Date.now()): Promise<boolean> {
  const store = getStore();
  // Stop at the first full counter, so somebody already blocked cannot use up the shared ones.
  if ((await store.hit(pairKey(req, username), WINDOW_MS, now)) > SIGN_IN_LIMITS.nameAndNetwork) return false;
  if ((await store.hit(keyOf('network', network(req)), WINDOW_MS, now)) > SIGN_IN_LIMITS.network) return false;
  return (await store.hit(keyOf('name', username.toLowerCase()), WINDOW_MS, now)) <= SIGN_IN_LIMITS.name;
}

export async function signInSucceeded(req: Request, username: string): Promise<void> {
  await getStore().clearHits(pairKey(req, username));
}
