import { test, expect } from '../fixtures';
import { STATE, users, WEB_URL } from '../test-env';

test('D5: organiser creates 2-seat event, student books both, organiser sees full', async ({ browser }) => {
  const organiserContext = await browser.newContext({ storageState: STATE.organiser });
  const studentContext = await browser.newContext({ storageState: STATE.student });

  const organiserPage = await organiserContext.newPage();
  const studentPage = await studentContext.newPage();

  try {
    const title = `Playwright Sync ${Date.now()}`;
    const startsAt = `${new Date().getFullYear() + 1}-03-15T18:00`;

    await organiserPage.goto(`${WEB_URL}/events/new`, { waitUntil: 'networkidle' });

    // If redirected to /login, log in as organiser and go back to /events/new
    if (/\/login/.test(organiserPage.url())) {
      await organiserPage.getByLabel(/email/i).fill(users.organiser.email);
      await organiserPage.getByLabel(/password/i).fill(users.organiser.password);
      await organiserPage.getByRole('button', { name: /log in|sign in/i }).click();
      await organiserPage.waitForURL(/^(?!.*\/login)/, { timeout: 10000 });
      await organiserPage.goto(`${WEB_URL}/events/new`, { waitUntil: 'networkidle' });
    }

    await expect(organiserPage).toHaveURL(/\/events\/new$/, { timeout: 10000 });

    const titleInput = organiserPage
      .getByLabel(/title|name/i)
      .or(organiserPage.locator('input[name*="title" i], #title'))
      .first();
    await titleInput.fill(title);

    const startsAtInput = organiserPage
      .getByLabel(/starts at|start|date/i)
      .or(organiserPage.locator('input[type*="datetime"], input[name*="start" i]'))
      .first();
    if (await startsAtInput.count()) {
      await startsAtInput.fill(startsAt);
    }

    await organiserPage.getByLabel(/location/i).fill('Main Hall');

    const capacityInput = organiserPage
      .getByLabel(/capacity|seats/i)
      .or(organiserPage.locator('input[name*="capacity" i], input[type="number"]'))
      .first();
    await capacityInput.fill('2');

    await organiserPage.getByRole('button', { name: /create|save|publish|submit/i }).click();

    await expect(organiserPage.getByRole('heading', { name: new RegExp(title, 'i') })).toBeVisible();
    const eventUrl = organiserPage.url();

    await studentPage.goto(eventUrl, { waitUntil: 'networkidle' });
    await studentPage.getByLabel(/seats/i).fill('2');
    await studentPage.getByRole('button', { name: /book/i }).click();
    await expect(studentPage).toHaveURL(/\/my-bookings$/);

    await organiserPage.reload({ waitUntil: 'networkidle' });
    await expect(organiserPage.getByText(/this event is full/i)).toBeVisible();
  } finally {
    await Promise.allSettled([organiserContext.close(), studentContext.close()]);
  }
});