import { getStore } from './store';

/** What we count, one total per day. The browser may only send the ones in CLIENT_COUNTS. */
export const CLIENT_COUNTS = ['visit', 'tutorial_finished', 'practice_started', 'practice_finished', 'same_device_started'] as const;
export const SERVER_COUNTS = ['guest_joined', 'account_created', 'room_created', 'room_joined', 'match_started', 'match_finished', 'match_left', 'match_ended_by_host'] as const;
export type CountName = (typeof CLIENT_COUNTS)[number] | (typeof SERVER_COUNTS)[number];

export const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

/** Add one to today's total. Counting must never break play, so a failure is only logged. */
export async function track(name: CountName, now = Date.now()) {
  try {
    await getStore().bump(name, dayOf(now));
  } catch (err) {
    console.error('[kingdom-chaos] could not count', name, err);
  }
}
