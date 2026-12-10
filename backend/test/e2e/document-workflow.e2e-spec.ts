import { createRole, loginWithRole } from '../support/role-settings';
import { randomUUID } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { FixedClock } from '../../src/platform/time/clock';
import { LaunchProjectUseCase } from '../../src/modules/projects/application/launch-project.use-case';
import { createTestApp, type TestApp } from '../support/app';
import { dataOf, errorOf, type ApiClient } from '../support/http';
import { salesActor, salesDeal } from '../support/sales';
import { fixedCalculation } from '../support/calculations';
import { Role } from '../support/roles';
import type { ContractView, VersionView } from '../support/contracts';
type Proposal = {
  id: string;
  version: number;
  kind: string;
  items: { name: string }[];
};

describe('Документы: полный сценарий и приватные файлы', () => {
  let t: TestApp;
  let pdf: string;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-09T12:00:00Z')),
    });
    const document = await PDFDocument.create();
    document.addPage().drawText('Approved agreement and scope');
    pdf = Buffer.from(await document.save()).toString('base64');
  });
  afterAll(async () => {
    await t.close();
  });
  async function upload(
    api: ApiClient,
    binding: {
      type: string;
      dealId?: string;
      proposalId?: string;
      contractVersionId?: string;
    },
    base64 = pdf,
  ) {
    return dataOf<{ id: string }>(
      await api
        .post('/private-files', {
          fileName: 'document.pdf',
          base64,
          ...binding,
        })
        .expect(201),
    );
  }
  it('общее КП на 1.2 без услуг/расчёта: файл, отправка, неизменяемость, новая версия и PDF', async () => {
    const owner = await salesActor(t);
    const other = await salesActor(t);
    const { deal } = await salesDeal(t, owner.user.id);
    await t.prisma.deal.update({
      where: { id: deal.id },
      data: { stage: 'QUALIFICATION' },
    });
    const body = {
      title: 'Знакомство с агентством',
      reason: 'Предварительная информация',
      requestKey: randomUUID(),
    };
    const proposal = dataOf<Proposal>(
      await owner.api
        .post(`/deals/${deal.id}/general-proposals`, body)
        .expect(201),
    );
    expect(proposal.items).toEqual([]);
    expect(
      dataOf<Proposal>(
        await owner.api
          .post(`/deals/${deal.id}/general-proposals`, body)
          .expect(201),
      ).id,
    ).toBe(proposal.id);
    await owner.api
      .post(`/proposals/${proposal.id}/send`, { version: 1 })
      .expect(422);
    const file = await upload(owner.api, {
      type: 'PROPOSAL',
      dealId: deal.id,
      proposalId: proposal.id,
    });
    await other.api.get(`/private-files/${file.id}/download`).expect(404);
    await owner.api
      .post(`/proposals/${proposal.id}/send`, { version: 1 })
      .expect(200);
    await owner.api
      .patch(`/proposals/${proposal.id}/general`, {
        version: 2,
        title: 'Изменено',
      })
      .expect(422);
    const revision = dataOf<Proposal>(
      await owner.api
        .post(`/proposals/${proposal.id}/revisions`, {
          version: 2,
          reason: 'Уточнение презентации',
        })
        .expect(201),
    );
    expect(revision.id).not.toBe(proposal.id);
    const exported = dataOf<{ base64: string }>(
      await owner.api.get(`/proposals/${proposal.id}/pdf`).expect(200),
    );
    expect(
      (
        await PDFDocument.load(Buffer.from(exported.base64, 'base64'))
      ).getPageCount(),
    ).toBeGreaterThan(0);
    await other.api.get(`/proposals/${proposal.id}/pdf`).expect(404);
    const frozen = dataOf<{ clientName: string }>(
      await owner.api.get(`/proposals/${proposal.id}/preview`).expect(200),
    );
    await t.prisma.client.update({
      where: { id: deal.clientId },
      data: { name: 'Название после отправки' },
    });
    expect(
      dataOf<{ clientName: string }>(
        await owner.api.get(`/proposals/${proposal.id}/preview`).expect(200),
      ).clientName,
    ).toBe(frozen.clientName);
    await expect(
      t.prisma.proposalDocumentInfo.update({
        where: { proposalId: proposal.id },
        data: { clientSnapshot: { changed: true } },
      }),
    ).rejects.toThrow();

    expect(
      errorOf(
        await owner.api
          .post('/private-files', {
            fileName: 'fake.pdf',
            base64: Buffer.from('MZ executable').toString('base64'),
            type: 'PROPOSAL',
            dealId: deal.id,
            proposalId: revision.id,
          })
          .expect(422),
      ).code,
    ).toBe('DOCUMENT_FILE_INVALID');
  });
  it.each(['QAITADAN', 'ADWAVE'] as const)(
    '%s: КП → файлы/шаблон/правки → подпись → сбой и безопасный повтор запуска',
    async (direction) => {
      const sales = await salesActor(t);
      const ops = await salesActor(t, [Role.OPERATIONS_DIRECTOR]);
      const accountant = await salesActor(t, [Role.ACCOUNTANT]);
      const financier = await salesActor(t, [Role.FINANCIER]);
      const stranger = await salesActor(t);
      const { deal } = await salesDeal(
        t,
        sales.user.id,
        t.directions[direction],
      );
      await t.prisma.deal.update({
        where: { id: deal.id },
        data: { stage: 'PROJECT_CALCULATION' },
      });
      const calculation = await fixedCalculation(t, sales.api, deal.id);
      await t.prisma.deal.update({
        where: { id: deal.id },
        data: { stage: 'FINAL_PROPOSAL' },
      });
      const proposal = dataOf<Proposal>(
        await sales.api
          .post(`/deals/${deal.id}/proposals/from-calculation`, {
            calculationId: calculation.id,
            kind: 'FINAL',
          })
          .expect(201),
      );
      await sales.api
        .post(`/proposals/${proposal.id}/send`, { version: 1 })
        .expect(200);
      await upload(sales.api, {
        type: 'CONFIRMATION',
        dealId: deal.id,
        proposalId: proposal.id,
      });
      await sales.api
        .post(`/proposals/${proposal.id}/confirm`, {
          version: 2,
          confirmedOn: '2026-12-09',
          comment: 'Цена и объём согласованы',
        })
        .expect(200);
      const currentDeal = await t.prisma.deal.findUniqueOrThrow({
        where: { id: deal.id },
      });
      await sales.api
        .post(`/deals/${deal.id}/stage`, {
          version: currentDeal.version,
          stage: 'CONTRACT_APPROVAL',
        })
        .expect(200);
      const templateFile = await upload(accountant.api, { type: 'TEMPLATE' });
      const template = dataOf<{
        id: string;
        version: number;
        templateKey: string;
      }>(
        await accountant.api
          .post('/document-templates', {
            documentId: templateFile.id,
            name: `Шаблон ${direction}`,
            validFrom: '2026-01-01',
          })
          .expect(201),
      );
      await financier.api
        .get(`/private-files/${templateFile.id}/download`)
        .expect(403);
      await sales.api
        .post('/document-templates', {
          documentId: templateFile.id,
          name: 'Нет прав',
          validFrom: '2026-01-01',
        })
        .expect(403);
      const created = dataOf<{
        contract: ContractView;
        initialVersion: VersionView;
      }>(await ops.api.post('/contracts', { dealId: deal.id }).expect(201));
      const items = await t.prisma.contractItem.findMany({
        where: { contractVersionId: created.initialVersion.id },
        orderBy: { lineNo: 'asc' },
      });
      const fields = {
        version: 1,
        currency: 'KZT',
        startsOn: '2026-12-10',
        endsOn: '2027-01-09',
        templateVersionId: template.id,
        items: items.map(
          ({
            source,
            serviceId,
            name,
            billingType,
            workUnitId,
            volume,
            quantity,
            unitPrice,
          }) => ({
            source,
            serviceId,
            name,
            billingType,
            workUnitId,
            volume: volume?.toString() ?? null,
            quantity: quantity.toString(),
            unitPrice: unitPrice.toFixed(2),
          }),
        ),
      };
      let version = dataOf<VersionView>(
        await ops.api
          .put(`/contract-versions/${created.initialVersion.id}`, fields)
          .expect(200),
      );
      await ops.api
        .post(`/contract-versions/${version.id}/submit`, {
          version: version.version,
        })
        .expect(422);
      const draftFile = await upload(ops.api, {
        type: 'CONTRACT_DRAFT',
        dealId: deal.id,
        contractVersionId: version.id,
      });
      await upload(ops.api, {
        type: 'APPENDIX',
        dealId: deal.id,
        contractVersionId: version.id,
      });
      await ops.api
        .post(`/contract-versions/${version.id}/reviews`, {
          version: version.version,
          kind: 'CLIENT',
          clause: '3.1',
          text: 'Уточнить порядок приёмки',
          receivedOn: '2026-12-09',
        })
        .expect(201);
      version.version++;
      await ops.api
        .post(`/contract-versions/${version.id}/reviews`, {
          version: version.version,
          kind: 'LEGAL',
          text: 'Риски оценены, редакция согласована с юристом',
          receivedOn: '2026-12-09',
        })
        .expect(201);
      version.version++;
      version = dataOf<VersionView>(
        await ops.api
          .post(`/contract-versions/${version.id}/submit`, {
            version: version.version,
          })
          .expect(200),
      );
      await ops.api
        .post(`/contract-versions/${version.id}/approvals`, {
          version: version.version,
          decision: 'APPROVED',
        })
        .expect(422);
      version = dataOf<VersionView>(
        await ops.api
          .post(`/contract-versions/${version.id}/approvals`, {
            version: version.version,
            decision: 'APPROVED',
            bothPartiesAgreed: true,
          })
          .expect(200),
      );
      await stranger.api
        .get(`/private-files/${draftFile.id}/download`)
        .expect(404);
      await upload(accountant.api, {
        type: 'SIGNED',
        dealId: deal.id,
        contractVersionId: version.id,
      });
      const signedFile = await t.prisma.document.findFirstOrThrow({
        where: { type: 'SIGNED', contractVersionId: version.id },
      });
      const head = dataOf<ContractView>(
        await accountant.api
          .get(`/contracts/${created.contract.id}`)
          .expect(200),
      );
      await sales.api
        .post(`/contracts/${head.id}/sign`, {
          version: head.version,
          signedOn: '2026-12-09',
          signedDocumentId: signedFile.id,
        })
        .expect(403);
      await accountant.api
        .post(`/contracts/${head.id}/sign`, {
          version: head.version,
          signedOn: '2026-12-09',
          signedDocumentId: draftFile.id,
        })
        .expect(422);
      // Запуск проекта сразу после подписания падает: подпись остаётся, задание — FAILED
      const failure = jest
        .spyOn(t.app.get(LaunchProjectUseCase), 'execute')
        .mockRejectedValueOnce(new Error('Temporary integration failure'));
      await accountant.api
        .post(`/contracts/${head.id}/sign`, {
          version: head.version,
          signedOn: '2026-12-09',
          signedDocumentId: signedFile.id,
        })
        .expect(200);
      failure.mockRestore();
      await expect(
        t.prisma.documentContent.update({
          where: { documentId: signedFile.id },
          data: { bytes: Buffer.from('changed') },
        }),
      ).rejects.toThrow();
      const first = dataOf<{ state: string; attempts: number }>(
        await accountant.api.get(`/contracts/${head.id}/launch`).expect(200),
      );
      expect(first).toMatchObject({ state: 'FAILED', attempts: 1 });
      expect(
        (await t.prisma.contract.findUniqueOrThrow({ where: { id: head.id } }))
          .status,
      ).toBe('SIGNED');
      const launched = dataOf<{
        state: string;
        attempts: number;
        projectId: string | null;
      }>(
        await accountant.api
          .post(`/contracts/${head.id}/launch/retry`, {
            attempts: first.attempts,
          })
          .expect(200),
      );
      expect(launched.state).toBe('SUCCEEDED');
      await accountant.api
        .post(`/contracts/${head.id}/launch/retry`, {
          attempts: launched.attempts,
        })
        .expect(200);
      expect(await t.prisma.project.count({ where: { dealId: deal.id } })).toBe(
        1,
      );
      const project = await t.prisma.project.findUniqueOrThrow({
        where: { dealId: deal.id },
        include: { periods: true, scopeItems: true },
      });
      expect(project.periods).toHaveLength(1);
      expect(project.scopeItems).toHaveLength(items.length);
      expect(
        await t.prisma.projectLaunchEvent.count({ where: { dealId: deal.id } }),
      ).toBe(1);
      const ropStatus = dataOf<{
        state: string;
        projectId: string | null;
        canRetry: boolean;
      }>(await sales.api.get(`/contracts/${head.id}/launch`).expect(200));
      expect(ropStatus).toMatchObject({
        state: 'SUCCEEDED',
        projectId: null,
        canRetry: false,
      });
      await sales.api.get(`/projects/${project.id}`).expect(403);
      await accountant.api
        .post(`/document-templates/${template.id}/archive`, {
          version: template.version,
        })
        .expect(200);
      await ops.api
        .get(`/private-files/${templateFile.id}/download`)
        .expect(200);
    },
  );
  it('настраиваемая роль только шаблонов не получает договоры, деньги или запись', async () => {
    const ceo = await salesActor(t, [Role.CEO]);
    const role = await createRole(ceo.api, {
      grants: [{ resource: 'document_templates', level: 'READ', scope: 'ALL' }],
    });
    const reader = (await loginWithRole(t, role.id)).api;
    await reader.get('/document-templates').expect(200);
    await reader.get('/contracts').expect(403);
    await reader.get('/finance/parameter-sets').expect(403);
    await reader
      .post('/document-templates', {
        name: 'Запрещено',
        documentId: randomUUID(),
        validFrom: '2026-01-01',
      })
      .expect(403);
  });
});
