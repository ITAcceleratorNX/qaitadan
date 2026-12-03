import { formatDate, formatMoney, formatQuantity } from './format';

/** Intl разделяет разряды неразрывными пробелами: для сравнения они не важны. */
const plain = (text: string) => text.replace(/\s/g, ' ');

describe('format', () => {
  it('показывает сумму без копеек, если их нет', () => {
    expect(plain(formatMoney('1500000.00'))).toBe('1 500 000 ₸');
  });

  it('не теряет точность больших сумм: строка не превращается в float', () => {
    expect(plain(formatMoney('90071992547409.93'))).toBe(
      '90 071 992 547 409,93 ₸',
    );
  });

  it('округляет до тиынов половину от нуля', () => {
    expect(plain(formatMoney('10.005'))).toBe('10,01 ₸');
  });

  it('оставляет нечисловое значение как есть', () => {
    expect(formatMoney('—')).toBe('—');
  });

  it('убирает лишние нули объёма и переворачивает дату', () => {
    expect(formatQuantity('12.500')).toBe('12,5');
    expect(formatDate('2026-12-01')).toBe('01.12.2026');
  });
});
