import { IsIn, IsOptional } from 'class-validator';

export const DEMO_PERSONAS = ['sasha', 'petya', 'dima'] as const;
export type DemoPersona = (typeof DEMO_PERSONAS)[number];

export class DemoLoginDto {
  @IsOptional()
  @IsIn(DEMO_PERSONAS, { message: 'Некорректный демо-профиль' })
  persona?: DemoPersona;
}
