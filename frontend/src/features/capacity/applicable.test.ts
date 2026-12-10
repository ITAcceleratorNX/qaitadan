import { ADWAVE, QAITADAN, normFixture } from '../../test/capacityNorm';
import { employeeFixture } from '../../test/employee';
import { applicableRows, normSource, personalValues } from './applicable';

const employee = employeeFixture({
  specializations: [{ id: 's-1', name: 'SMM', level: 'MIDDLE' }],
  directions: [QAITADAN, ADWAVE],
});
const BASE = normFixture();
const PERSONAL = normFixture({
  id: 'norm-personal',
  employee: { id: employee.id, fullName: employee.fullName },
  direction: QAITADAN,
  value: '20',
});

describe('applicableRows', () => {
  const fitsAll = () => true;

  it('строка на каждую специализацию, направление и показатель', () => {
    const rows = applicableRows(employee, [BASE, PERSONAL], fitsAll);
    expect(rows.map((row) => row.direction.name)).toEqual([
      'Adwave',
      'Qaitadan',
    ]);
  });

  it('не берёт нормативы другого уровня и несовместимые направления', () => {
    const senior = normFixture({
      id: 'senior',
      level: 'SENIOR',
      metric: 'UNITS_PER_MONTH',
    });
    expect(applicableRows(employee, [senior], fitsAll)).toEqual([]);
    const onlyQaitadan = (_: string, directionId: string) =>
      directionId === QAITADAN.id;
    expect(
      applicableRows(employee, [BASE], onlyQaitadan).map(
        (row) => row.direction.id,
      ),
    ).toEqual([QAITADAN.id]);
  });

  it('переопределение начинается с показателя строки и текущего значения', () => {
    const [row] = applicableRows(employee, [BASE], () => true);
    expect(personalValues(employee, row, BASE)).toMatchObject({
      specializationId: 's-1',
      directionId: ADWAVE.id,
      metric: 'WORK_UNITS',
      workUnitId: BASE.workUnit?.id,
      periodCount: '1',
      periodUnit: 'MONTH',
      target: 'VALUE',
      value: '30',
    });
  });

  it('источник — по сотруднику и направлению норматива', () => {
    expect(normSource(PERSONAL)).toBe('Индивидуальный по направлению');
    expect(normSource({ ...PERSONAL, direction: null })).toBe(
      'Индивидуальный общий',
    );
    expect(normSource({ ...BASE, direction: QAITADAN })).toBe(
      'Базовый по направлению',
    );
    expect(normSource(BASE)).toBe('Общий базовый');
  });
});
