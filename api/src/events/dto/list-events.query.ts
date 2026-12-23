import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CATEGORIES, type Category } from '../event.entity.js';

export const SORT_FIELDS = ['startsAt', 'title', 'createdAt'] as const;

// GET /events?category=talk&search=lab&sort=title&order=asc&page=2&pageSize=10
// Query values always arrive as strings: @Type(() => Number) turns "2" into 2.
export class ListEventsQuery {
  @IsOptional()
  @IsIn(CATEGORIES)
  category?: Category;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  // Only these columns: never pass a client's text straight into orderBy
  @IsOptional()
  @IsIn(SORT_FIELDS)
  sort?: (typeof SORT_FIELDS)[number] = 'startsAt';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc' = 'asc';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  // A maximum, so nobody can ask for a million rows in one request
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize?: number = 10;
}
