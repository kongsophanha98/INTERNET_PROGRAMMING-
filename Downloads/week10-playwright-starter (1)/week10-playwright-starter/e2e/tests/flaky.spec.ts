import { test, expect } from '../fixtures';
import { STATE, users, WEB_URL } from '../test-env';

// Part F: these 4 tests fail. The app is fine: each test is wrong.
// Find why (read the error, open the trace), fix the TEST, and write one line
// above it saying what was wrong. Do not change the app.

test.describe('as student', () => {
  test.use({ storageState: STATE.student });

  test('F1: booking opens My bookings', async ({ page, createEvent }) => {
    const event = await createEvent({ capacity: 5 });
    await page.goto(`/events/${event.id}`);
    await page.getByLabel('Seats').fill('1');
    await page.getByRole('button', { name: 'Book' }).click();
    // Used synchronous page.url() instead of web-first toHaveURL, and ran as organiser instead of student.
    await expect(page).toHaveURL(/\/my-bookings$/);
  });

test('F3: cancelling a booking', async ({ page, createEvent }) => {
    const event = await createEvent({ capacity: 5 });
    // Booking setup used wrong role/missing fixture, and broad div selector matched <div id="app">.
    await page.goto(`/events/${event.id}`);
    await page.getByLabel('Seats').fill('1');
    await page.getByRole('button', { name: 'Book' }).click();
    await expect(page).toHaveURL(/\/my-bookings$/);

    const row = page.getByRole('listitem').filter({ hasText: event.title });
    // Accept browser confirm dialog if the Cancel button triggers one.
    page.once('dialog', (dialog) => dialog.accept());
    await row.getByRole('button', { name: 'Cancel' }).click();
    await expect(row).toBeHidden();
  });
});

test.describe('as organiser', () => {
  test.use({ storageState: STATE.organiser });

  test('F4: creating an event', async ({ page }) => {
    const futureStartsAt = `${new Date().getFullYear() + 1}-03-15T10:00`;

    await page.goto('/events/new', { waitUntil: 'networkidle' });
    // Wait for client-side redirect to /login before checking URL, then log in as organiser.
    if (/\/login/.test(page.url())) {
      await page.getByLabel(/email/i).fill(users.organiser.email);
      await page.getByLabel(/password/i).fill(users.organiser.password);
      await page.getByRole('button', { name: /log in|sign in/i }).click();
      await page.waitForURL(/^(?!.*\/login)/, { timeout: 10000 });
      await page.goto('/events/new', { waitUntil: 'networkidle' });
    }

    await page.getByLabel('Title').fill(`Hack Day ${Date.now()}`);
    await page.getByLabel('Starts at').fill(futureStartsAt);
    await page.getByLabel('Location').fill('Lab 3');
    await page.getByRole('button', { name: 'Create event' }).click();
    await expect(page).toHaveURL(/\/events\/\d+$/);
  });
});

test('F2: opening the Git Workshop', async ({ page }) => {
  await page.goto('/');
  // getByText('Workshop') was too broad/ambiguous; target the Git Workshop link directly.
  await page.getByRole('link', { name: /git workshop/i }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Git Workshop');
});