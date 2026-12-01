import { applyDecorators } from '@nestjs/common';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { Trim, TrimToNull } from './trim.decorator';

/**
 * Обязательная строка без пробелов по краям, пустой быть не может.
 * Предел длины — как у колонки в БД (§5.1).
 */
export const Text = (maxLength: number): PropertyDecorator =>
  applyDecorators(Trim(), IsString(), IsNotEmpty(), MaxLength(maxLength));

/** Необязательная строка: null или пустая строка очищает поле. */
export const NullableText = (maxLength: number): PropertyDecorator =>
  applyDecorators(IsOptional(), TrimToNull(), IsString(), MaxLength(maxLength));
