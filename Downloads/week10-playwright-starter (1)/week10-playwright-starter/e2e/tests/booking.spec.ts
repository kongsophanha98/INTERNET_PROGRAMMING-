import { test, expect } from '../fixtures';
import { API_URL, STATE, WEB_URL } from '../test-env';

test.use({ storageState: STATE.student });

async function bookSeats(page: import('@playwright/test').Page, eventId: string | number, seats: number) {
  await page.goto(`${WEB_URL}/events/${eventId}`);
  await page.getByLabel(/seats/i).fill(String(seats));
  await page.getByRole('button', { name: /book/i }).click();
}

test.describe('Booking journeys (student)', () => {
  test('D1: book 2 of 5 seats redirects to /my-bookings with 2 seats', async ({ page, createEvent }) => {
    const event = await createEvent({ capacity: 5 });

    await bookSeats(page, event.id, 2);

    await expect(page).toHaveURL(/\/my-bookings$/);
    const row = page.locator('li, article, tr, div').filter({ hasText: event.title }).last();
    await expect(row).toContainText('2 seats');
  });

  test('D2: book 3 seats, cancel with confirm dialog, and verify API booked is 0', async ({
    page,
    createEvent,
    organiserApi,
  }) => {
    const event = await createEvent({ capacity: 5 });

    await bookSeats(page, event.id, 3);
    await expect(page).toHaveURL(/\/my-bookings$/);

    const row = page.locator('li, article, tr, div').filter({ hasText: event.title }).last();
    await expect(row).toBeVisible();

    let dialogMessage = '';
    page.once('dialog', async (dialog) => {
      dialogMessage = dialog.message();
      await dialog.accept();
    });

    await row.getByRole('button', { name: /cancel/i }).click();

    expect(dialogMessage).toMatch(/cancel/i);
    await expect(row).toBeHidden();

    const res = await organiserApi.get(`${API_URL}/events/${event.id}`);
    expect(res.ok()).toBeTruthy();
    const updated = await res.json();
    expect(updated.booked).toBe(0);
  });

  test('D3: requesting 4 of 3 seats shows error, stays on URL, and sends no POST', async ({
    page,
    createEvent,
  }) => {
    const event = await createEvent({ capacity: 3 });
    const eventUrl = `${WEB_URL}/events/${event.id}`;

    await page.goto(eventUrl);

    const bookingPosts: string[] = [];
    page.on('request', (req) => {
      if (req.method() === 'POST' && /bookings|events/i.test(req.url())) {
        bookingPosts.push(req.url());
      }
    });

    await page.getByLabel(/seats/i).fill('4');
    await page.getByRole('button', { name: /book/i }).click();

    await expect(page.getByText('You can book at most 3 seats.')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/events/${event.id}$`));
    expect(bookingPosts).toEqual([]);
  });

  test('D4: booking the same event twice shows duplicate booking alert', async ({ page, createEvent }) => {
    const event = await createEvent({ capacity: 5 });

    await bookSeats(page, event.id, 1);
    await expect(page).toHaveURL(/\/my-bookings$/);

    await bookSeats(page, event.id, 1);
    await expect(page.getByRole('alert')).toContainText('You already booked this event');
  });
});