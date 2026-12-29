import { Transform } from 'class-transformer';
import { IsInt, IsString, IsUUID, Max, MaxLength, Min, ValidateIf } from 'class-validator';

export class CreateSettlementDto {
  @IsUUID('4', { message: 'Укажите корректного отправителя' })
  fromUserId: string;

  @IsUUID('4', { message: 'Укажите корректного получателя' })
  toUserId: string;

  @IsInt({ message: 'Сумма должна быть целым числом копеек' })
  @Min(1, { message: 'Сумма перевода должна быть больше нуля' })
  @Max(1_000_000_000, { message: 'Сумма превышает допустимый лимит' })
  amountKopecks: number;

  @ValidateIf((_obj: unknown, value: unknown) => value !== undefined && value !== null)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(200)
  note?: string | null;
}
