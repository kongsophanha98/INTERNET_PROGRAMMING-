export type Category = "talk" | "workshop" | "social" | "sport";

export interface CampusEvent {
  id: number;
  title: string;
  category: Category;
  startsAt: string; // ISO date, e.g. "2026-11-02T09:00:00Z"
  location: string;
  capacity: number;
  booked: number;   // seats already taken
  description: string;
  organiserId: number;
  imageUrl: string | null; // e.g. "/uploads/3f9c...e1.png", served by the API
}

// One page of a list, as GET /events returns it (week 11)
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export type SortField = "startsAt" | "title" | "createdAt";

// What the events page can ask for. It lives in the URL: /?search=lab&page=2
export interface EventQuery {
  search?: string;
  category?: Category;
  sort?: SortField;
  order?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

// What the "new event" form sends: the server sets id, booked and organiserId
export type EventInput = Omit<CampusEvent, "id" | "booked" | "organiserId" | "imageUrl">;

// From week 8 a booking belongs to the logged-in user: no name or email in it
export interface Booking {
  id: number;
  eventId: number;
  userId: number;
  seats: number;
  createdAt: string;
  // GET /bookings includes the event's title and date (week 11)
  event?: Pick<CampusEvent, "id" | "title" | "startsAt">;
}

export type BookingInput = Pick<Booking, "seats">;

export type Role = "STUDENT" | "ORGANISER";

// The user as the API returns it (never with the password hash)
export interface User {
  id: number;
  email: string;
  name: string;
  role: Role;
}

export interface Credentials {
  email: string;
  password: string;
}

export interface RegisterInput extends Credentials {
  name: string;
}

// Field name -> error message, only for fields that have an error
export type FormErrors<T> = Partial<Record<keyof T, string>>;
