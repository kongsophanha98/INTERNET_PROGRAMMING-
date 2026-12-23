import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DATABASE_URL } from './test-env';

const apiDir = fileURLToPath(new URL('../api', import.meta.url));

// Runs once before all tests (after the web servers have started).
// Empties the e2e database and inserts the seed users and the six events again,
// so every run starts from the same data. The tables already exist: the API's
// web server command ran `prisma migrate deploy` before starting the API.
export default function globalSetup(): void {
  execSync('npx tsx prisma/seed.ts', {
    cwd: apiDir,
    env: { ...process.env, DATABASE_URL },
    stdio: 'inherit',
  });
}
