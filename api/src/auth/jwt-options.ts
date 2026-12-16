import type { JwtModuleOptions } from '@nestjs/jwt';

// No fallback secret: a default like 'secret' would let anyone sign their own tokens.
// The app refuses to start instead.
export function jwtOptions(
  env: NodeJS.ProcessEnv = process.env,
): JwtModuleOptions {
  const secret = env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be set and at least 32 characters long');
  }
  return { secret, signOptions: { expiresIn: '1h' } };
}
