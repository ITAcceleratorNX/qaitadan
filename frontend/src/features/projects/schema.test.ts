import {
  allocationSchema,
  allocationVolume,
  replaceSchema,
  endBody,
} from './schema';

describe('формы команды проекта', () => {
  it('замена без причины не проходит', () => {
    const result = replaceSchema.safeParse({
      projectRoleId: 'r',
      employeeId: 'e',
      comment: '   ',
    });
    expect(result.success).toBe(false);
  });
  it('объём строкой с точкой; пусто — снять распределение', () => {
    const volume = (plannedVolume: string) =>
      allocationVolume(
        allocationSchema.parse({ assignmentId: 'a', plannedVolume }),
      );
    expect(volume('2,5')).toBe('2.5');
    expect(volume('')).toBeNull();
    expect(
      allocationSchema.safeParse({ assignmentId: 'a', plannedVolume: '0' })
        .success,
    ).toBe(false);
  });
  it('снятие: дата и комментарий — только если указаны', () => {
    expect(endBody({ reason: 'REMOVED', endsOn: '', comment: ' ' })).toEqual({
      reason: 'REMOVED',
      comment: null,
    });
  });
});

describe('снятие участника', () => {
  const form = { reason: 'REMOVED' as const, comment: '' };
  it('последний день участия входит в срок: в API уходит следующий день', () => {
    expect(endBody({ ...form, endsOn: '2026-12-31' })).toMatchObject({
      endsOn: '2027-01-01',
    });
    expect(endBody({ ...form, endsOn: '' })).not.toHaveProperty('endsOn');
  });
});
