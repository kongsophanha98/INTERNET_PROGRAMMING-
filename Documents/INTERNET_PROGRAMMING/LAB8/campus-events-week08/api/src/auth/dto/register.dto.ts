import { IsEmail, IsString, Length } from 'class-validator';

export class RegisterDto {
  @IsEmail()
  email: string;

  // 72 is the most that some hashing schemes read; long passphrases are fine
  @IsString()
  @Length(8, 72)
  password: string;

  @IsString()
  @Length(2, 100)
  name: string;
}
