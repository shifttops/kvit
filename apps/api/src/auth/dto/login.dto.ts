import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @IsEmail({}, { message: 'Укажите корректный email' })
  @MaxLength(120)
  email: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password: string;
}
