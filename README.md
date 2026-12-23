# Week 11 practice: real-world API features

The app is the week 10 solution plus the parts of week 11 that are not the point of the
exercise (the `imageUrl` migration, `ImageStorage`, config validation, the request logger,
the Vue pager and upload control). You write the parts marked TODO.

```bash
cd api
cp .env.example .env
npm install                  # new: @nestjs/config, @nestjs/swagger, @types/multer
npx prisma migrate dev       # applies event_image (a new imageUrl column)
npm test                     # 3 unit tests fail until A1/A2
npm run test:e2e             # 16 e2e tests fail until A–D are done
cd ../web && npm install
npm test                     # 6 tests fail until E1/E2
```

| TODO | File | What |
| --- | --- | --- |
| A1 | `api/src/events/dto/list-events.query.ts` | `sort`, `order`, `page`, `pageSize` with validation and defaults |
| A2 | `api/src/events/events.service.ts` | `findAll` returns one page and the total (`skip`, `take`, `count`) |
| B1 | `api/src/events/events.controller.ts` | `POST /events/:id/image` with `FileInterceptor` and `ParseFilePipeBuilder` |
| C1 | `api/src/common/prisma-exception.filter.ts` | P2002 → 409, P2025 → 404, P2003 → 409 |
| D1 | `api/src/setup.ts` | Swagger at `/docs` |
| E1 | `web/src/api/events.ts` | the query string for `GET /events` |
| E2 | `web/src/api/events.ts`, `web/src/api/http.ts` | upload with `FormData`, without a JSON Content-Type |

Done when: API 33 unit and 53 e2e tests pass, web 56 tests pass, and in the browser you can
search, change pages (the list shows 6 events a page: create a seventh event as the organiser to see page 2) and upload a
picture as the organiser.
