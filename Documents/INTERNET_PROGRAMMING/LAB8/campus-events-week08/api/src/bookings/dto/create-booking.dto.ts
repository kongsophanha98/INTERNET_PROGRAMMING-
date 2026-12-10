import { IsInt, Max, Min } from 'class-validator';

// The name and email used to be in the body. Now they come from the logged-in
// user, so a client cannot book in someone else's name.
export class CreateBookingDto {
  @IsInt()
  @Min(1)
  @Max(4)
  seats: number;
}
