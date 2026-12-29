import { accountFromRequest } from '@/server/auth';
import { error, json, readJson, withServerErrors } from '@/server/http';
import { leaveRoom } from '@/server/rooms';

/** Leave a room or match. In the lobby the host may send `playerId` to remove somebody else. */
export const POST = withServerErrors(async (req: Request, ctx: { params: Promise<{ code: string }> }) => {
  const account = await accountFromRequest(req);
  if (!account) return error('Sign in first.', 401);
  const { code } = await ctx.params;
  const body = await readJson<{ playerId?: unknown }>(req);
  const playerId = typeof body?.playerId === 'string' ? body.playerId : undefined;
  const left = await leaveRoom({ code, accountId: account.id, playerId });
  return left.ok ? json({ ok: true }) : error(left.error, left.status);
});
