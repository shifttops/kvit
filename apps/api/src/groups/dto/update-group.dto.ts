import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';

export class UpdateGroupDto {
  @ValidateIf((_obj: unknown, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2, { message: 'Название группы должно быть не короче 2 символов' })
  @MaxLength(80, { message: 'Название группы должно быть не длиннее 80 символов' })
  name?: string;

  @ValidateIf((_obj: unknown, value: unknown) => value !== undefined && value !== null)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(240, { message: 'Описание не должно превышать 240 символов' })
  description?: string | null;
}
