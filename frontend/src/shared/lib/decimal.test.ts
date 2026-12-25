import {
  movePoint,
  compare,
  hasFraction,
  isDecimal,
  multiply,
  round,
  subtract,
  sum,
} from './decimal';

describe('decimal', () => {
  it('сравнивает строки без потери точности', () => {
    expect(compare('2', '10')).toBe(-1);
    expect(compare('6.50', '6.5')).toBe(0);
    expect(compare('0.30', '0.1')).toBe(1);
  });

  it('складывает без ошибок двоичной дроби', () => {
    expect(sum(['0.1', '0.2'])).toBe('0.3');
    expect(sum(['1500000.50', '0.05', '3'])).toBe('1500003.55');
  });

  it('вычитает и отрицательные числа', () => {
    expect(subtract('66666.67', '60000')).toBe('6666.67');
    expect(subtract('45000', '-5000.5')).toBe('50000.5');
  });

  it('умножает количество на цену точно', () => {
    expect(multiply('2.5', '1999.99')).toBe('4999.975');
    expect(multiply('3', '333333333333.33')).toBe('999999999999.99');
  });

  it('округляет половину от нуля, как Money на backend', () => {
    expect(round('4999.975', 2)).toBe('4999.98');
    expect(round('-0.005', 2)).toBe('-0.01');
    expect(round('7', 2)).toBe('7.00');
  });

  it('отличает число от произвольной строки', () => {
    expect(isDecimal('12.30')).toBe(true);
    expect(isDecimal('1e3')).toBe(false);
    expect(isDecimal('')).toBe(false);
  });

  it('видит ненулевую дробную часть', () => {
    expect(hasFraction('10.50')).toBe(true);
    expect(hasFraction('10.00')).toBe(false);
  });

  it('сдвигает запятую без float: доля ↔ процент', () => {
    expect(movePoint('0.03', 2)).toBe('3');
    expect(movePoint('0.125000', 2)).toBe('12.5');
    expect(movePoint('1.000000', 2)).toBe('100');
    expect(movePoint('0', 2)).toBe('0');
    expect(movePoint('3', -2)).toBe('0.03');
    expect(movePoint('12.5', -2)).toBe('0.125');
    expect(movePoint('100', -2)).toBe('1');
    expect(movePoint('0.0001', -2)).toBe('0.000001');
  });
});
