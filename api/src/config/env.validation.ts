import 'reflect-metadata'; // class-transformer needs it when this runs before Nest starts
import { plainToInstance } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

// Every setting the API reads from the environment, in one place, checked at start-up.
// A missing or wrong value stops the app with a clear message, instead of failing
// later at the first request that needs it.
export class Env {
  @IsIn(['development', 'production', 'test'])
  NODE_ENV: 'development' | 'production' | 'test' = 'development';

  @Matches(/^postgres(ql)?:\/\//, {
    message: 'DATABASE_URL must start with postgresql://',
  })
  DATABASE_URL: string;

  @IsString()
  @MinLength(32)
  JWT_SECRET: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @IsString()
  WEB_ORIGIN: string = 'http://localhost:5173';

  @IsString()
  UPLOAD_DIR: string = 'uploads';

  @IsOptional()
  @IsIn(['log', 'warn', 'error'])
  LOG_LEVEL?: 'log' | 'warn' | 'error';
}

export function validateEnv(raw: Record<string, unknown>): Env {
  const env = plainToInstance(Env, raw, { enableImplicitConversion: true });
  const errors = validateSync(env, { skipMissingProperties: false });
  if (errors.length > 0) {
    const lines = errors.flatMap((e) => Object.values(e.constraints ?? {}));
    throw new Error(`Invalid environment:\n  ${lines.join('\n  ')}`);
  }
  return env;
}
