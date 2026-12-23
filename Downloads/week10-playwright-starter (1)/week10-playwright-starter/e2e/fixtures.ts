import { test as base, expect, request, type APIRequestContext } from '@playwright/test';
import { API_URL, users } from './test-env';

export interface CampusEvent {
  id: number;
  title: string;
  category: 'talk' | 'workshop' | 'social' | 'sport';
  startsAt: string;
  location: string;
  capacity: number;
  booked: number;
  description: string;
}
type NewEvent = Partial<Omit<CampusEvent, 'id' | 'booked'>>;

interface Fixtures {
  /** Calls the API directly, logged in as the organiser. */
  organiserApi: APIRequestContext;
  /** Creates a fresh event through the API, and deletes it after the test. */
  createEvent: (fields?: NewEvent) => Promise<CampusEvent>;
}

// A date a month from now: the API and the form only accept events in the future
const inAMonth = () => new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();

// Fixtures give each test what it needs. A test asks for one by name:
//   test('...', async ({ page, createEvent }) => { ... })
// Playwright creates it before the test and runs the code after `use` as clean-up.
export const test = base.extend<Fixtures>({
  organiserApi: async ({}, use) => {
    const api = await request.newContext({ baseURL: API_URL });
    const { email, password } = users.organiser;
    const res = await api.post('/auth/login', { data: { email, password } });
    expect(res.status(), await res.text()).toBe(200);
    const { accessToken } = await res.json();
    await api.dispose();

    const authed = await request.newContext({
      baseURL: API_URL,
      extraHTTPHeaders: { Authorization: `Bearer ${accessToken}` },
    });
    await use(authed);
    await authed.dispose();
  },

  createEvent: async ({ organiserApi }, use) => {
    const created: number[] = [];
    await use(async (fields = {}) => {
      const res = await organiserApi.post('/events', {
        data: {
          // A unique title, so tests running at the same time never pick each other's event
          title: `E2E event ${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          category: 'workshop',
          startsAt: inAMonth(),
          location: 'Lab 2',
          capacity: 10,
          description: 'Created by a Playwright test.',
          ...fields,
        },
      });
      expect(res.status()).toBe(201);
      const event = (await res.json()) as CampusEvent;
      created.push(event.id);
      return event;
    });
    // Clean-up after the test, even if it failed (bookings are deleted with the event)
    for (const id of created) await organiserApi.delete(`/events/${id}`);
  },
});

export { expect };
