import { employeeFixture } from '../../test/employee';
import { employeeBody, employeeSchema, employeeValues } from './schema';

describe('специализации в форме сотрудника', () => {
  const values = employeeValues(
    employeeFixture({
      directions: [{ id: 'd-1', code: 'SMM', name: 'SMM', color: '#2563EB' }],
      specializations: [{ id: 's-1', name: 'SMM', level: 'SENIOR' }],
    }),
    undefined,
  );

  it('отправляет специализацию с уровнем, пустой уровень — null', () => {
    const body = employeeBody({
      ...values,
      specializations: [
        { name: 'SMM', level: 'SENIOR' },
        { name: 'Таргет', level: '' },
      ],
    });
    expect(body.specializations).toEqual([
      { name: 'SMM', level: 'SENIOR' },
      { name: 'Таргет', level: null },
    ]);
  });

  it('не даёт выбрать одну специализацию дважды', () => {
    const result = employeeSchema.safeParse({
      ...values,
      specializations: [
        { name: 'SMM', level: 'JUNIOR' },
        { name: 'SMM', level: 'SENIOR' },
      ],
    });
    expect(result.error?.issues.map(({ message }) => message)).toContain(
      'Специализация уже выбрана',
    );
  });
});
