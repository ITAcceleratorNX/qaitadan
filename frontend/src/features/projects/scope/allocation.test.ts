import {
  allocationSchemaFor,
  allocationVolume,
  checkAllocation,
  type AllocationForm,
} from './allocation';

const REEL = { name: 'Рилс', quantityPrecision: 0 };
const form = (values: Partial<AllocationForm>): AllocationForm => ({
  assignmentId: 'a-1',
  mode: 'VOLUME',
  plannedVolume: '',
  share: '',
  ...values,
});
const errors = (values: Partial<AllocationForm>, unit = REEL) =>
  allocationSchemaFor('20', unit)
    .safeParse(form(values))
    .error?.issues.map(({ message }) => message);

describe('распределение позиции', () => {
  it('количество — строкой с точкой; пусто — снять распределение', () => {
    expect(allocationVolume(form({ plannedVolume: '2,5' }), '20')).toBe('2.5');
    expect(allocationVolume(form({}), '20')).toBeNull();
    expect(errors({ plannedVolume: '0' })).toHaveLength(1);
  });

  it('60 % и 40 % от 20 роликов — это ровно 12 и 8', () => {
    const volume = (share: string) =>
      allocationVolume(form({ mode: 'SHARE', share }), '20');
    expect(volume('60')).toBe('12');
    expect(volume('40')).toBe('8');
    expect(volume('12,5')).toBe('2.5');
  });

  it('дробное количество из доли не округляется, а просит точный объём', () => {
    expect(errors({ mode: 'SHARE', share: '60' })).toBeUndefined();
    expect(errors({ mode: 'SHARE', share: '7' })).toEqual([
      'Это 1,4, а у единицы «Рилс» — целое количество. Укажите точный объём',
    ]);
    expect(
      errors(
        { mode: 'SHARE', share: '7' },
        { name: 'Час', quantityPrecision: 1 },
      ),
    ).toBeUndefined();
    expect(errors({ plannedVolume: '1,5' })).toEqual([
      'Для единицы «Рилс» — целое количество',
    ]);
  });

  it.each(['', '0', '101', '-5', 'много'])('доля «%s» не проходит', (share) => {
    expect(errors({ mode: 'SHARE', share })).toEqual([
      'Доля: больше 0 и не выше 100, до 4 знаков',
    ]);
  });

  it('остаток после сохранения учитывает прежний план исполнителя', () => {
    const item = { unallocatedVolume: '8' };
    const current = { allocated: '12', accepted: '9', reserved: '1' };
    expect(checkAllocation(item, current, '20')).toEqual({
      rest: '0',
      committed: '10',
      belowCommitted: false,
    });
    expect(checkAllocation(item, current, '21').rest).toBe('-1');
    expect(checkAllocation(item, current, '9').belowCommitted).toBe(true);
    expect(checkAllocation(item, current, null).belowCommitted).toBe(true);
    expect(checkAllocation({}, undefined, '5')).toEqual({
      rest: null,
      committed: '0',
      belowCommitted: false,
    });
  });
});
