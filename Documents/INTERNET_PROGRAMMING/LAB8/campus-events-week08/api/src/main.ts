import 'dotenv/config'; // reads .env into process.env
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './setup.js';

async function bootstrap() {
  // Fail at start-up, not at the first login, if the secret is missing
  if (!process.env.JWT_SECRET)
    throw new Error('JWT_SECRET is not set (see .env.example)');
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
