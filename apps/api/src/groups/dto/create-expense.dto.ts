import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  SPLIT_MODES,
  type SplitMode,
} from '../../common/categories';

export class ManualShareDto {
  @IsUUID('4')
  userId: string;

  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  amountKopecks: number;
}

export class CreateExpenseDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1, { message: 'Укажите название расхода' })
  @MaxLength(120, { message: 'Название не должно превышать 120 символов' })
  title: string;

  @IsIn(EXPENSE_CATEGORIES, { message: 'Выберите корректную категорию' })
  category: ExpenseCategory;

  @IsInt({ message: 'Сумма должна быть целым числом копеек' })
  @Min(1, { message: 'Сумма расхода должна быть больше нуля' })
  @Max(1_000_000_000, { message: 'Сумма превышает допустимый лимит' })
  amountKopecks: number;

  @IsUUID('4', { message: 'Укажите корректного плательщика' })
  paidByUserId: string;

  @IsIn(SPLIT_MODES, { message: 'Некорректный способ деления' })
  splitMode: SplitMode;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  participantIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ManualShareDto)
  shares?: ManualShareDto[];

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Дата должна быть в формате YYYY-MM-DD' })
  @IsDateString({ strict: true }, { message: 'Укажите существующую календарную дату' })
  expenseDate?: string;
}
