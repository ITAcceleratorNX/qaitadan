import {
  allocationSchema,
  allocationVolume,
  endBody,
  replaceSchema,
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
