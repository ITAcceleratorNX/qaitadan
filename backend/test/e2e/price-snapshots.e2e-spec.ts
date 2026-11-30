import { Role } from '@prisma/client';
import request from 'supertest';
import { type TestApp, createTestApp } from '../support/app';
import { createSnapshotProject } from '../support/factories';
import { API, loginAs } from '../support/http';

/**
 * Критерий ТЗ: изменение справочных цен и ставок не меняет уже согласованные значения проекта.
 * Заменяет npm run verify:snapshots, который менял прайс в рабочей базе (DATA-2).
 */
describe('Снимки цен и ставок в проекте (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  it('не меняются при изменении услуги, пакета и ставки сотрудника через API', async () => {
    const ops = await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR);
    const { project, service, pkg, employee } = await createSnapshotProject(
      t.prisma,
    );
    const readSnapshots = () =>
      t.prisma.project.findUniqueOrThrow({
        where: { id: project.id },
        select: {
          projectServices: true,
          projectPackages: true,
          assignments: true,
        },
      });
    const before = await readSnapshots();

    await request(t.server)
      .patch(`${API}/catalog/services/${service.id}`)
      .set(ops.auth)
      .send({ unitPrice: 999999, name: 'Новое название' })
      .expect(200);
    await request(t.server)
      .patch(`${API}/catalog/packages/${pkg.id}`)
      .set(ops.auth)
      .send({ price: 888888, name: 'Новый пакет' })
      .expect(200);
    await request(t.server)
      .patch(`${API}/employees/${employee.id}`)
      .set(ops.auth)
      .send({ baseRate: 777777, rateUnit: 'проект' })
      .expect(200);

    // Справочник действительно изменился, снимки — нет
    const updated = await t.prisma.service.findUniqueOrThrow({
      where: { id: service.id },
    });
    expect(updated.unitPrice.toFixed(2)).toBe('999999.00');
    expect(await readSnapshots()).toEqual(before);
  });
});
