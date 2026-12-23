import { jwtOptions } from './jwt-options.js';

describe('jwtOptions', () => {
  it('refuses to start without a secret', () => {
    expect(() => jwtOptions({})).toThrow(/JWT_SECRET/);
  });

  it('refuses a short, guessable secret', () => {
    expect(() => jwtOptions({ JWT_SECRET: 'secret' })).toThrow(/32/);
  });

  it('uses the secret from the environment', () => {
    const secret = 'x'.repeat(32);
    expect(jwtOptions({ JWT_SECRET: secret }).secret).toBe(secret);
  });
});
