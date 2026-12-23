import { validateEnv } from './env.validation.js';

describe('validateEnv', () => {
  const valid = {
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/campus_events',
    JWT_SECRET: 'x'.repeat(32),
  };

  it('fills in the defaults and turns PORT into a number', () => {
    const env = validateEnv({ ...valid, PORT: '8080' });
    expect(env.PORT).toBe(8080);
    expect(env.UPLOAD_DIR).toBe('uploads');
    expect(env.WEB_ORIGIN).toBe('http://localhost:5173');
  });

  it('stops the app with every problem listed', () => {
    expect(() =>
      validateEnv({
        DATABASE_URL: 'mysql://x',
        JWT_SECRET: 'short',
        PORT: 'abc',
      }),
    ).toThrow(
      /DATABASE_URL must start with postgresql[\s\S]*JWT_SECRET[\s\S]*PORT/,
    );
  });
});
