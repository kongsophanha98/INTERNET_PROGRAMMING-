# Week 12 Answers

## 1. Polling vs. Server-Sent Events (SSE) vs. WebSockets
Polling repeatedly sends HTTP requests on a timer, which is simple to build but wastes bandwidth and adds delay when nothing has changed. SSE keeps a single HTTP connection open for one-way server-to-client updates, which is lighter than polling and works great for live feeds or notifications. WebSockets provide a full-duplex, persistent connection so both client and server can send messages immediately with minimal overhead, making them ideal for interactive real-time apps (and Socket.IO adds automatic reconnection and room support on top).

## 2. Why mutations stay on HTTP while sockets only announce updates
Keeping creates, updates, and deletes on regular HTTP endpoints lets the app reuse its existing REST validation, DTOs, authentication guards, status codes, and database transactions. The WebSocket gateway then simply broadcasts the result to interested clients after the database commit succeeds, so nobody ever receives a "ghost" update for a failed transaction.

## 3. Forged token & room security
If a client tries to connect with a forged or expired JWT, the gateway verifies the token signature and expiration during the connection handshake and rejects or disconnects the socket immediately. Because users are placed into personal rooms (like `user:<id>`) based on the *verified* token payload on the server—never on a user ID sent by the client—a malicious user cannot join someone else's room to eavesdrop on their notifications.

## 4. Multi-server load balancer & scaling WebSockets
With multiple API instances behind a load balancer, a user connected to Server A will not receive events emitted only in Server B's in-memory socket map. To fix this, you run a shared pub/sub adapter (such as `@socket.io/redis-adapter` backed by Redis) so every server instance broadcasts and receives events across the whole cluster.

## 5. Missed cron reminders on server restart
An in-memory `@Cron` job only fires while the process is alive, so if the server restarts or crashes during the one-hour window (23–24 hours before an event), those reminders are skipped forever. In production, you fix this by persisting state (for example, storing a `reminderSentAt` timestamp on each booking/event and querying unsent reminders that are due) or by using a durable job queue (like BullMQ backed by Redis) that survives restarts and retries failed jobs.