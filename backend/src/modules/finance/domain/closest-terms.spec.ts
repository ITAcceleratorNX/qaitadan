import { closestTerms } from './closest-terms';

const term = (
  id: string,
  specializationId: string | null = null,
  directionId: string | null = null,
) => ({ id, specializationId, directionId });
const editor = { specializationId: 'editor', directionId: 'production' };
const ids = (terms: ReturnType<typeof term>[], target = editor) =>
  closestTerms(terms, target).map(({ id }) => id);

describe('closestTerms', () => {
  it('специализация точнее направления, вместе — точнее всего', () => {
    const common = term('common');
    const direction = term('direction', null, 'production');
    const role = term('role', 'editor');
    const both = term('both', 'editor', 'production');
    expect(ids([common, direction, role, both])).toEqual(['both']);
    expect(ids([common, direction, role])).toEqual(['role']);
    expect(ids([common, direction])).toEqual(['direction']);
  });

  it('чужая роль и чужое направление не подходят', () => {
    expect(ids([term('smm', 'smm'), term('ads', null, 'adwave')])).toEqual([]);
  });

  it('равные варианты возвращаются все: выбирает человек', () => {
    expect(ids([term('first'), term('second')])).toEqual(['first', 'second']);
  });
});
