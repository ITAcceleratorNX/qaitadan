import { endBody, replaceSchemaFor } from './schema';

describe('формы команды проекта', () => {
  it('замена без причины не проходит', () => {
    const result = replaceSchemaFor(() => '3').safeParse({
      projectRoleId: 'r',
      employeeId: 'e',
      comment: '   ',
      handover: [],
    });
    expect(result.success).toBe(false);
  });
  it('передать можно не больше свободного остатка', () => {
    const issues = (plannedVolume: string) =>
      replaceSchemaFor(() => '3')
        .safeParse({
          projectRoleId: 'r',
          employeeId: 'e',
          comment: 'Отпуск',
          handover: [{ scopeItemId: 'i', name: 'Рилс', plannedVolume }],
        })
        .error?.issues.map(({ message }) => message);
    expect(issues('3')).toBeUndefined();
    expect(issues('')).toBeUndefined();
    expect(issues('3,5')).toEqual(['Свободно только 3']);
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
