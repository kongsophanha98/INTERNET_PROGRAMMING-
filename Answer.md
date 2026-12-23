# Week 11 Answers

## 1. Why do `findMany` and `count` run in one transaction? What could go wrong if they did not?
Running `findMany` and `count` inside one `$transaction` reads from a consistent snapshot so `items` and `total` match the same database state. Without a transaction, concurrent inserts or deletes between the two queries can cause mismatched totals, duplicate rows across pages, or skipped items.

## 2. A client sends `sort=passwordHash`. What would happen without the `@IsIn` check?
Without `@IsIn(SORT_FIELDS)`, untrusted query input could reach `orderBy` directly. That can trigger Prisma validation errors or HTTP 500s, expose internal column/schema details in error messages, or let clients sort on fields that were never meant to be queried.

## 3. Name three ways to tell a file's type: the file name, the `Content-Type` header, the first bytes. Which can the client fake, and which does our API trust?
The client can fake both the file name (for example, renaming a text file to `photo.png`) and the `Content-Type` header in a multipart request. Our API trusts the first bytes (magic bytes) inspected by the file-type validator rather than client-supplied labels.

## 4. Why does the request logger not log request bodies or the `Authorization` header?
Omitting `Authorization` headers and request bodies prevents bearer tokens, passwords, and personal data from ending up in log files where more people or tools can read them. It also keeps logs smaller and easier to scan during debugging.

## 5. The search box waits 300 ms before it asks the server, and the store ignores out-of-date answers. Describe the bug each one prevents.
Waiting 300 ms (debouncing) stops the UI from firing a new request on every single keystroke, which avoids unnecessary load and racey traffic while someone is still typing. Ignoring out-of-date answers (via the `latest` guard) prevents a slow older response from arriving after a newer one and overwriting the current results on screen.