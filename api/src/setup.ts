import { ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import { resolve } from 'node:path';
import { PrismaExceptionFilter } from './common/prisma-exception.filter.js';
import { requestLogger } from './common/request-logger.js';
import { SocketIoAdapter } from './realtime/socket-io.adapter.js';

// Shared by main.ts and the e2e tests, so tests run the app exactly as it runs for real
export function configureApp(app: NestExpressApplication) {
  const config = app.get(ConfigService);

  // Security headers on every response (nosniff, frame-ancestors, HSTS, ...)
  // and no `X-Powered-By: Express`. Pictures may be shown by the Vue app on
  // another port of the same site, so allow same-site (not any site).
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));

  if (config.get('NODE_ENV') !== 'test') app.use(requestLogger);

  // Validate every request body and query against its DTO class
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // strip properties that are not in the DTO...
      forbidNonWhitelisted: true, // ...or rather, refuse the request with 400
      transform: true, // turn the plain JSON into an instance of the DTO
    }),
  );

  // Known Prisma errors become 404 / 409 in the same format as other errors
  app.useGlobalFilters(
    new PrismaExceptionFilter(app.get(HttpAdapterHost).httpAdapter),
  );

  // Only our own front end may read responses from the browser,
  // and open a WebSocket (the socket.io handshake is checked the same way)
  app.enableCors({ origin: config.get('WEB_ORIGIN') });
  app.useWebSocketAdapter(
    new SocketIoAdapter(app, config.getOrThrow('WEB_ORIGIN')),
  );

  // The uploaded pictures, at /uploads/<name>. No directory listing, no dotfiles.
  app.useStaticAssets(resolve(config.getOrThrow<string>('UPLOAD_DIR')), {
    prefix: '/uploads/',
    index: false,
    dotfiles: 'deny',
  });

  // API documentation generated from the controllers and DTOs: /docs (and /docs-json)
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Campus Events API')
      .setVersion('0.11.0')
      .addBearerAuth()
      .build(),
  );
  SwaggerModule.setup('docs', app, document);
}
