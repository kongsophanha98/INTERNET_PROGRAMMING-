import {
  ArgumentsHost,
  Catch,
  ConflictException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '../generated/prisma/client.js';

// One place that turns known database errors into the same JSON as every other error:
//   { statusCode, message, error }
// Without it, a unique email that two people register at the same moment is a 500.
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter extends BaseExceptionFilter {
  catch(exception: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const http = toHttpException(exception);
    // Unknown codes fall through to Nest's default: a plain 500 (and a log line)
    super.catch(http ?? exception, host);
  }
}

export function toHttpException(
  e: Prisma.PrismaClientKnownRequestError,
): HttpException | undefined {
  switch (e.code) {
    case 'P2002': // unique constraint
      return new ConflictException('This already exists');
    case 'P2025': // the row to update or delete was not found
      return new NotFoundException('Not found');
    case 'P2003': // foreign key: the related row does not exist
      return new ConflictException('A related record is missing');
    default:
      return undefined;
  }
}
