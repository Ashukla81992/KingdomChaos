import { expect, test, type Browser, type Page } from '@playwright/test';

/** Inviting, joining as a guest, leaving, and coming back. */
async function visitor(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await context.addInitScript(() => localStorage.setItem('kc:howto:off', '1'));
  return context.newPage();
}

async function hostRoom(browser: Browser, seats: number) {
  const host = await visitor(browser);
  await host.goto('/online');
  await host.getByLabel('Your name').fill('Asha');
  await host.getByRole('button', { name: 'Play now' }).click();
  await host.getByRole('button', { name: String(seats), exact: true }).click();
  await host.getByRole('button', { name: 'Create room' }).click();
  const code = (await host.getByTestId('room-code').textContent())!.trim();
  return { host, code };
}

async function joinByLink(browser: Browser, code: string, name: string) {
  const page = await visitor(browser);
  await page.goto(`/room/${code}`);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Join the match' }).click();
  await expect(page.getByText('Waiting for the host to start…')).toBeVisible();
  return page;
}

test('a friend joins from the invite link as a guest; leaving and removing free the seat', async ({ browser }) => {
  const { host, code } = await hostRoom(browser, 2);
  const ravi = await joinByLink(browser, code, 'Ravi');
  await expect(host.getByText('Players 2/2')).toBeVisible();

  const late = await visitor(browser);
  await late.goto(`/room/${code}`);
  await expect(late.getByText(/This room is full/)).toBeVisible();

  await ravi.getByRole('button', { name: 'Leave' }).click();
  await expect(host.getByText('Players 1/2')).toBeVisible();

  const zoe = await joinByLink(browser, code, 'Zoe');
  await host.getByRole('button', { name: /^Remove Zoe/ }).click();
  await expect(host.getByText('Players 1/2')).toBeVisible();
  await expect(zoe.getByRole('button', { name: 'Join the match' })).toBeVisible();
});

test('a match has a turn clock, and leaving for good gives the rival the win', async ({ browser }) => {
  const { host, code } = await hostRoom(browser, 2);
  const ravi = await joinByLink(browser, code, 'Ravi');
  await host.getByRole('button', { name: 'Start match' }).click();
  await expect(host.locator('[data-turn-clock]')).toBeVisible();
  await expect(ravi.getByText('First to 4 gems wins').first()).toBeVisible();

  await host.getByRole('button', { name: /Leave/ }).first().click();
  await host.locator('[data-leave-for-good]').click();
  await expect(ravi.getByText('You win!')).toBeVisible();
});

test('a practice game can be resumed after closing the page', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kc:howto:off', '1'));
  await page.goto('/practice');
  await page.getByRole('button', { name: 'Start practice' }).click();
  await expect(page.locator('[data-turn-banner]')).toBeVisible();
  await page.goto('/practice');
  await expect(page.getByText('Resume your match?')).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.locator('[data-turn-banner]')).toBeVisible();
});
