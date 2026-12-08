import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { createSnapshotProject } from '../support/factories';
import { clientFor, dataOf, loginAs } from '../support/http';

/**
 * Критерий ТЗ: изменение справочных цен и ставок не меняет уже согласованные значения проекта.
 * Заменяет npm run verify:snapshots, который менял прайс в рабочей базе (DATA-2).
 */
describe('Снимки условий и объёмов в проекте (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  it('не меняются при изменении услуги, пакета и условий оплаты через API', async () => {
    const ops = clientFor(
      t.server,
      await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR),
    );
    const { project, service, pkg, employee, paymentTerm } =
      await createSnapshotProject(t.prisma);
    const readSnapshots = () =>
      t.prisma.project.findUniqueOrThrow({
        where: { id: project.id },
        select: {
          scopeItems: true,
          assignments: true,
        },
      });
    const before = await readSnapshots();
    const terms = `/employees/${employee.id}/payment-terms`;

    await ops
      .patch(`/catalog/services/${service.id}`, {
        unitPrice: '999999',
        name: 'Новое название',
        version: 1,
      })
      .expect(200);
    await ops
      .patch(`/catalog/packages/${pkg.id}`, {
        price: '888888',
        name: 'Новый пакет',
        version: 1,
      })
      .expect(200);
    // И новые условия, и исправление прежних
    await ops
      .post(terms, {
        scheme: 'PER_PROJECT',
        perProjectAmount: '777777',
        reason: 'Согласована проектная ставка',
        validFrom: '2026-06-01',
      })
      .expect(201);
    const correction = await ops
      .put(`${terms}/${paymentTerm.id}`, {
        scheme: 'FIXED',
        fixedAmount: '666666',
        reason: 'Согласована корректировка оклада',
      })
      .expect(200);

    // Справочники действительно изменились, снимки и назначения — нет
    const updated = await t.prisma.service.findUniqueOrThrow({
      where: { id: service.id },
    });
    expect(updated.unitPrice?.toFixed(2)).toBe('999999.00');
    const corrected = await t.prisma.paymentTerm.findUniqueOrThrow({
      where: { id: paymentTerm.id },
    });
    expect(corrected.fixedAmount).toEqual(paymentTerm.fixedAmount);
    expect(dataOf(correction)).toMatchObject({ fixedAmount: '666666.00' });
    expect(await readSnapshots()).toEqual(before);
  });
});
