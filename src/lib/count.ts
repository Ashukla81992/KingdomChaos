type ClientCount = 'visit' | 'tutorial_finished' | 'practice_started' | 'practice_finished' | 'same_device_started';

/** Add one to a daily total on the server. Sends only the name of what happened, and never gets in the way of play. */
export function count(name: ClientCount) {
  try {
    void fetch('/api/count', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }), keepalive: true }).catch(() => {});
  } catch {}
}

const VISIT_KEY = 'kc:visitDay';
/** One visit per browser per day. The date stays in this browser. */
export function countVisit() {
  const day = new Date().toISOString().slice(0, 10);
  try {
    if (window.localStorage.getItem(VISIT_KEY) === day) return;
    window.localStorage.setItem(VISIT_KEY, day);
  } catch {
    return;
  }
  count('visit');
}
