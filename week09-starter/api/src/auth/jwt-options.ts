import type { JwtModuleOptions } from '@nestjs/jwt';

const WEAK_SECRETS = new Set(['secret', 'changeme', 'default', 'jwt_secret']);

export function jwtOptions(env: NodeJS.ProcessEnv = process.env): JwtModuleOptions {
  const secret = env.JWT_SECRET?.trim();

  if (!secret) {
    throw new Error('JWT_SECRET environment variable is required');
  }

  if (secret.length < 32 || WEAK_SECRETS.has(secret.toLowerCase())) {
    throw new Error('JWT_SECRET must be at least 32 characters long and not a guessable default');
  }

  return {
    secret,
    signOptions: { expiresIn: '1h' },
  };
}