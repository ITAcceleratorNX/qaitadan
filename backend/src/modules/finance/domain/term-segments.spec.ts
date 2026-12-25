import {
  boundedSegments,
  segmentOn,
  segmentsWithin,
  type TermSegment,
} from './term-segments';

const segment = (
  id: string,
  validFrom: string,
  paymentTermId: string | null = `term-${id}`,
): TermSegment => ({ id, validFrom, paymentTermId });
const DECEMBER = { validFrom: '2026-12-01', validTo: null };

describe('отрезки условий назначения', () => {
  it('новая ставка с 16-го: прежний отрезок закончился накануне, разрыва нет', () => {
    expect(
      boundedSegments(DECEMBER, [
        segment('a', '2026-12-01'),
        segment('b', '2026-12-16'),
      ]),
    ).toEqual([
      { ...segment('a', '2026-12-01'), validTo: '2026-12-16' },
      { ...segment('b', '2026-12-16'), validTo: null },
    ]);
  });

  it('до первой согласованной ставки — отрезок без условий', () => {
    expect(
      boundedSegments(DECEMBER, [segment('a', '2026-12-10')]),
    ).toMatchObject([
      { id: null, paymentTermId: null, validTo: '2026-12-10' },
      { id: 'a', validFrom: '2026-12-10', validTo: null },
    ]);
    expect(boundedSegments(DECEMBER, [])).toEqual([
      {
        id: null,
        paymentTermId: null,
        validFrom: '2026-12-01',
        validTo: null,
      },
    ]);
  });

  it('участник ушёл раньше будущей ставки: её отрезка нет', () => {
    expect(
      boundedSegments({ ...DECEMBER, validTo: '2026-12-16' }, [
        segment('a', '2026-12-01'),
        segment('b', '2026-12-16'),
      ]),
    ).toEqual([{ ...segment('a', '2026-12-01'), validTo: '2026-12-16' }]);
  });

  it('отрезок на дату: граница принадлежит новому, вне участия — ближайший', () => {
    const rows = boundedSegments(DECEMBER, [
      segment('a', '2026-12-01'),
      segment('b', '2026-12-16'),
    ]);
    expect(segmentOn(rows, '2026-12-15')?.id).toBe('a');
    expect(segmentOn(rows, '2026-12-16')?.id).toBe('b');
    expect(segmentOn(rows, '2026-11-01')?.id).toBe('a');
    expect(segmentOn([], '2026-12-16')).toBeUndefined();
  });

  it('в месяц попадают отрезки, у которых в нём есть хотя бы день', () => {
    const rows = boundedSegments(DECEMBER, [
      segment('a', '2026-12-01'),
      segment('b', '2027-01-01'),
    ]);
    const ids = (from: string, to: string) =>
      segmentsWithin(rows, from, to).map(({ id }) => id);
    expect(ids('2026-12-01', '2026-12-31')).toEqual(['a']);
    expect(ids('2026-12-15', '2027-01-01')).toEqual(['a', 'b']);
    expect(ids('2027-01-01', '2027-01-31')).toEqual(['b']);
  });
});
