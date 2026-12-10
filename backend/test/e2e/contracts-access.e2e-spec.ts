import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import {
  type ContractView,
  type VersionView,
  draftContract,
  readyContractDeal,
} from '../support/contracts';
import { type ApiClient, dataOf } from '../support/http';
import { createSnapshotProject } from '../support/factories';
import { salesActor } from '../support/sales';

describe('Договоры: роли, направления и связанные файлы', () => {
  let t: TestApp;
  let ops: ApiClient;
  beforeAll(async () => {
    t = await createTestApp();
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
  });
  afterAll(async () => {
    await t.close();
  });
  it.each(Object.values(Role))(
    '%s: полные чужие договоры видят только руководство и финансы, запись ограничена',
    async (role) => {
      const fixture = await draftContract(t, ops);
      const actor = await salesActor(t, [role]);
      const full = (
        [
          Role.CEO,
          Role.OPERATIONS_DIRECTOR,
          Role.FINANCIER,
          Role.ACCOUNTANT,
        ] as readonly Role[]
      ).includes(role);
      const scoped = (
        [
          Role.SALES_HEAD,
          Role.TEAM_LEAD,
          Role.OPERATIONS_MARKETER,
          Role.PERFORMER,
        ] as readonly Role[]
      ).includes(role);
      await actor.api
        .get(`/contracts/${fixture.contract.id}`)
        .expect(full ? 200 : scoped ? 404 : 403);
      await actor.api
        .get(`/contract-versions/${fixture.version.id}`)
        .expect(full ? 200 : scoped ? 404 : 403);
      const canCreate = role === Role.CEO || role === Role.OPERATIONS_DIRECTOR;
      const ready = await readyContractDeal(t);
      await actor.api
        .post('/contracts', { dealId: ready.deal.id })
        .expect(canCreate ? 201 : 403);
      if (!canCreate)
        await actor.api
          .put(`/contract-versions/${fixture.version.id}`, {
            version: 1,
            currency: 'KZT',
            items: [],
          })
          .expect(403);
      if (role !== Role.ACCOUNTANT) {
        await actor.api
          .put(`/contracts/${fixture.contract.id}/number`, {
            version: 1,
            number: 'Ручной номер',
          })
          .expect(403);
        await actor.api
          .post(`/contracts/${fixture.contract.id}/sign`, {
            version: 1,
            signedOn: '2026-12-01',
            signedDocumentId: '00000000-0000-4000-8000-000000000001',
          })
          .expect(403);
      }
    },
  );
  it('РОП видит свои договоры только в направлениях своей роли; смена ответственного сразу закрывает все связанные данные', async () => {
    const owner = await salesActor(t, [Role.SALES_HEAD], [t.directions.ADWAVE]);
    const fixture = await draftContract(t, ops, { ownerId: owner.user.id });
    await owner.api.get(`/contracts/${fixture.contract.id}`).expect(200);
    await owner.api.get(`/deals/${fixture.deal.id}/contracts`).expect(200);
    const otherDirection = await draftContract(t, ops, {
      ownerId: owner.user.id,
      directionId: t.directions.QAITADAN,
    });
    await owner.api.get(`/contracts/${otherDirection.contract.id}`).expect(404);
    const next = await salesActor(t);
    const deal = await t.prisma.deal.findUniqueOrThrow({
      where: { id: fixture.deal.id },
    });
    await ops
      .put(`/deals/${deal.id}/responsible`, {
        version: deal.version,
        responsibleUserId: next.user.id,
      })
      .expect(200);
    await owner.api.get(`/contracts/${fixture.contract.id}`).expect(404);
    await owner.api.get(`/contract-versions/${fixture.version.id}`).expect(404);
    await owner.api
      .get(`/contract-versions/${fixture.version.id}/approvals`)
      .expect(404);
    await next.api.get(`/contracts/${fixture.contract.id}`).expect(200);
  });
  it('финансист видит связанные договоры, но не получает изменение сделки или доступ к её КП', async () => {
    const fixture = await draftContract(t, ops);
    const finance = await salesActor(t, [Role.FINANCIER]);
    const contracts = dataOf<{ items: ContractView[] }>(
      await finance.api.get(`/deals/${fixture.deal.id}/contracts`).expect(200),
    );
    expect(contracts.items.map((c) => c.id)).toContain(fixture.contract.id);
    const version = dataOf<VersionView>(
      await finance.api
        .get(`/contract-versions/${fixture.version.id}`)
        .expect(200),
    );
    expect(version.amount).toBe('100.00');
    await finance.api.get(`/proposals/${fixture.proposal.id}`).expect(403);
    await finance.api
      .patch(`/deals/${fixture.deal.id}`, { version: 1, title: 'Чужая правка' })
      .expect(403);
  });
  it('файл с двумя контекстами не раскрывается через один видимый, если другой скрыт', async () => {
    const owner = await salesActor(t);
    const own = await draftContract(t, ops, { ownerId: owner.user.id });
    const foreign = await draftContract(t, ops);
    const visible = await t.prisma.document.create({
      data: {
        type: 'CONTRACT',
        fileName: 'Видимый.pdf',
        dealId: own.deal.id,
        contractId: own.contract.id,
      },
    });
    const hidden = await t.prisma.document.create({
      data: {
        type: 'CONTRACT',
        fileName: 'Скрытый.pdf',
        dealId: own.deal.id,
        contractId: foreign.contract.id,
      },
    });
    const result = dataOf<{ items: { id: string }[]; meta: { total: number } }>(
      await owner.api.get('/documents').expect(200),
    );
    expect(result.items.map((d) => d.id)).toContain(visible.id);
    expect(result.items.map((d) => d.id)).not.toContain(hidden.id);
    const foreignOnly = dataOf<{ items: ContractView[] }>(
      await owner.api
        .get(`/contracts?clientId=${foreign.client.id}`)
        .expect(200),
    );
    expect(foreignOnly.items).toEqual([]);
  });
  it('видимая сделка не открывает файл скрытого клиента или проекта без настроенной области', async () => {
    const owner = await salesActor(t);
    const own = await draftContract(t, ops, { ownerId: owner.user.id });
    const foreign = await draftContract(t, ops);
    const { project } = await createSnapshotProject(t.prisma);
    const bindings = [
      { clientId: own.client.id },
      { clientId: foreign.client.id },
      { projectId: project.id },
    ];
    const files = await Promise.all(
      bindings.map((binding) =>
        t.prisma.document.create({
          data: {
            type: 'CONTRACT',
            fileName: 'Связанный файл.pdf',
            dealId: own.deal.id,
            ...binding,
          },
        }),
      ),
    );
    const result = dataOf<{ items: { id: string }[] }>(
      await owner.api.get('/documents').expect(200),
    );
    const visible = new Set(result.items.map((d) => d.id));
    expect(files.map((file) => visible.has(file.id))).toEqual([
      true,
      false,
      false,
    ]);
  });
});
