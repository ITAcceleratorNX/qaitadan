import { validateSync } from 'class-validator';
import { IsPositiveDecimal } from './is-positive-decimal.decorator';

class Dto {
  @IsPositiveDecimal({ integer: 3, fraction: 2 })
  value!: unknown;
}

function isValid(value: unknown): boolean {
  return validateSync(Object.assign(new Dto(), { value })).length === 0;
}

describe('IsPositiveDecimal', () => {
  it.each(['1', '520.15', '999.99', '0.01', '001.5'])('принимает %s', (v) => {
    expect(isValid(v)).toBe(true);
  });

  it.each([
    '0',
    '0.00',
    '000',
    '-1',
    '1000',
    '1.234',
    '1.',
    '.5',
    '1e3',
    '1,5',
    ' 1',
    '1\n',
    '',
    1,
    null,
    undefined,
  ])('отклоняет %p', (v) => {
    expect(isValid(v)).toBe(false);
  });
});
