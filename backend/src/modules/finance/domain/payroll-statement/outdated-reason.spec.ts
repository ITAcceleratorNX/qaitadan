import type { LineChange } from './changes';
import { outdatedReason } from './outdated-reason';

const change = (difference: string): LineChange => ({
  key: difference,
  before: null,
  after: null,
  difference,
});

describe('Причина возврата в черновик', () => {
  it.each([
    [['6666.67'], 'строк — 1, к выплате +6\u00a0666,67 ₸'],
    [
      ['1000.00', '-1234567.50'],
      'строк — 2, к выплате −1\u00a0233\u00a0567,50 ₸',
    ],
    [['500.00', '-500.00'], 'строк — 2, сумма к выплате прежняя'],
  ])('%j → %s', (differences, text) => {
    expect(outdatedReason(differences.map(change))).toBe(
      `Изменились исходные данные: ${text}`,
    );
  });

  it('изменилось только основание — суммы прежние', () => {
    expect(outdatedReason([])).toBe(
      'Изменились основания начислений, суммы остались прежними',
    );
  });
});
