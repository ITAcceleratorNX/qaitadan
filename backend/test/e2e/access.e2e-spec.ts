import { WORK_ACCESS } from '../support/work-access';
import { PROJECT_ACCESS } from '../support/project-access';
import { DOCUMENT_ACCESS } from '../support/document-access';
import { ROLE_ACCESS } from '../support/role-access';
import { sendRoute as send } from '../support/send-route';
import { Controller, Get, HttpCode } from '@nestjs/common';
import { Role } from '../support/roles';
import request from 'supertest';
import { RequirePermission } from '../../src/access/policy';
import { Public } from '../../src/platform/http/access-rule';
import { type TestApp, createTestApp } from '../support/app';
import { API, errorOf, loginAs } from '../support/http';
import { type Route, describeRule, listRoutes } from '../support/routes';

/**
 * Правило доступа каждого маршрута. Новый маршрут или изменённое правило роняет тест,
 * пока строка не обновлена, — так изменение доступа всегда видно на ревью.
 */
const EXPECTED_ACCESS: Readonly<Record<string, string>> = {
  ...DOCUMENT_ACCESS,
  ...ROLE_ACCESS,
  'GET /health/live': 'public',
  'GET /health/ready': 'public',
  'POST /auth/login': 'public',
  'POST /auth/refresh': 'public',
  'POST /auth/logout': 'authenticated',
  'POST /auth/logout-all': 'authenticated',
  'POST /auth/change-password': 'authenticated',
  'GET /auth/me': 'authenticated',
  'POST /private-files': 'authenticated',
  'GET /private-files': 'authenticated',
  'GET /private-files/:id/download': 'authenticated',
  'GET /document-templates': 'document_templates.read',
  'POST /document-templates': 'document_templates.write',
  'POST /document-templates/:id/archive': 'document_templates.write',
  'GET /contract-versions/:id/reviews': 'contract.read',
  'POST /contract-versions/:id/reviews': 'contract.write',
  'GET /contracts/:id/launch': 'authenticated',
  'POST /contracts/:id/launch/retry': 'authenticated',
  'POST /deals/:dealId/general-proposals': 'deal.write',
  'POST /proposals/:id/revisions': 'deal.write',
  'GET /proposals/:id/pdf': 'deal.read',
  'PATCH /proposals/:id/general': 'deal.write',
  'GET /access-log': 'access_log.read',
  'GET /audit': 'audit.read',
  'POST /users': 'users.manage',
  'GET /users': 'users.manage',
  'GET /users/assignees': 'employees.write',
  'GET /users/:id': 'users.manage',
  'PUT /users/:id/roles': 'users.manage',
  'POST /users/:id/reset-password': 'users.manage',
  'POST /users/:id/deactivate': 'users.manage',
  'POST /users/:id/activate': 'users.manage',
  'GET /clients': 'client.minimal.read',
  'GET /clients/:id': 'client.minimal.read',
  'POST /clients': 'client.write',
  'POST /clients/duplicates': 'client.write',
  'PATCH /clients/:id': 'client.write',
  'GET /clients/:clientId/contacts': 'client.read',
  'POST /clients/:clientId/contacts': 'client.write',
  'PATCH /client-contacts/:id': 'client.write',
  'POST /client-contacts/:id/anonymize': 'personal_data.erase',
  'GET /deals': 'deal.amount.read',
  'GET /deals/:id': 'deal.amount.read',
  'GET /deals/:id/history': 'deal.read',
  'POST /deals/with-client': 'deal.write',
  'GET /deals/:id/changes': 'deal.read',
  'GET /deals/:id/notes': 'deal.read',
  'POST /deals/:id/notes': 'deal.write',
  'GET /deals/:dealId/calculation-context': 'deal.finance.read',
  'POST /deals/:dealId/calculations/preview': 'deal.finance.read',
  'GET /deals/:dealId/calculations': 'deal.finance.read',
  'POST /deals/:dealId/calculations': 'deal.write',
  'GET /calculations/:id': 'deal.finance.read',
  'PUT /calculations/:id': 'deal.write',
  'POST /calculations/:id/fix': 'deal.write',
  'POST /deals': 'deal.write',
  'PATCH /deals/:id': 'deal.write',
  'POST /deals/:id/stage': 'deal.write',
  'POST /deals/:id/lose': 'deal.write',
  'POST /deals/:id/return': 'deal.write',
  'PUT /deals/:id/responsible': 'deal.reassign',
  'GET /deals/:dealId/proposals': 'deal.read',
  'POST /deals/:dealId/proposals': 'deal.write',
  'POST /deals/:dealId/proposals/from-calculation': 'deal.write',
  'GET /proposals/:id': 'deal.read',
  'GET /proposals/:id/preview': 'deal.read',
  'PUT /proposals/:id': 'deal.write',
  'POST /proposals/:id/send': 'deal.write',
  'POST /proposals/:id/approve': 'deal.write',
  'POST /proposals/:id/confirm': 'deal.write',
  'POST /proposals/:id/reject': 'deal.write',
  ...PROJECT_ACCESS,
  ...WORK_ACCESS,
  'GET /references/directions': 'references.read',
  'GET /references/directions/:id': 'references.read',
  'GET /references/directions/:id/complexity-levels': 'references.read',
  'POST /references/directions': 'directions.manage',
  'PATCH /references/directions/:id': 'directions.manage',
  'POST /references/directions/:id/archive': 'directions.manage',
  'POST /references/directions/:id/restore': 'directions.manage',
  'PATCH /references/complexity-levels/:id': 'references.write',
  'GET /references/exchange-rates': 'references.read',
  'POST /references/exchange-rates': 'references.write',
  'PATCH /references/exchange-rates/:id': 'references.write',
  'GET /references/enums': 'references.read',
  'GET /references/work-units': 'references.read',
  'GET /references/work-units/:id': 'references.read',
  'POST /references/work-units': 'references.write',
  'PATCH /references/work-units/:id': 'references.write',
  'POST /references/work-units/:id/archive': 'references.write',
  'POST /references/work-units/:id/restore': 'references.write',
  'GET /references/project-roles': 'references.read',
  'GET /references/project-roles/:id': 'references.read',
  'POST /references/project-roles': 'references.write',
  'PATCH /references/project-roles/:id': 'references.write',
  'POST /references/project-roles/:id/archive': 'references.write',
  'POST /references/project-roles/:id/restore': 'references.write',
  'GET /references/deal-loss-reasons': 'references.read',
  'GET /references/deal-loss-reasons/:id': 'references.read',
  'POST /references/deal-loss-reasons': 'references.write',
  'PATCH /references/deal-loss-reasons/:id': 'references.write',
  'POST /references/deal-loss-reasons/:id/archive': 'references.write',
  'POST /references/deal-loss-reasons/:id/restore': 'references.write',
  'GET /references/prolongation-refusal-reasons': 'references.read',
  'GET /references/prolongation-refusal-reasons/:id': 'references.read',
  'POST /references/prolongation-refusal-reasons': 'references.write',
  'PATCH /references/prolongation-refusal-reasons/:id': 'references.write',
  'POST /references/prolongation-refusal-reasons/:id/archive':
    'references.write',
  'POST /references/prolongation-refusal-reasons/:id/restore':
    'references.write',
  'GET /catalog/services': 'catalog.read',
  'GET /catalog/services/:id': 'catalog.read',
  'GET /catalog/services/:id/prices': 'catalog.read',
  'GET /catalog/services/:id/prices/:priceId': 'catalog.read',
  'POST /catalog/services': 'catalog.write',
  'PATCH /catalog/services/:id': 'catalog.write',
  'POST /catalog/services/:id/archive': 'catalog.write',
  'POST /catalog/services/:id/restore': 'catalog.write',
  'GET /catalog/packages': 'catalog.read',
  'GET /catalog/packages/:id': 'catalog.read',
  'GET /catalog/packages/:id/prices': 'catalog.read',
  'GET /catalog/packages/:id/prices/:priceId': 'catalog.read',
  'POST /catalog/packages': 'catalog.write',
  'PATCH /catalog/packages/:id': 'catalog.write',
  'POST /catalog/packages/:id/archive': 'catalog.write',
  'POST /catalog/packages/:id/restore': 'catalog.write',
  'GET /employees': 'employees.read',
  'GET /employees/:id': 'employees.read',
  'POST /employees': 'employees.write',
  'PATCH /employees/:id': 'employees.write',
  'POST /employees/:id/archive': 'employees.write',
  'POST /employees/:id/restore': 'employees.write',
  'PUT /employees/:id/account': 'compensation.write',
  'POST /employees/:id/anonymize': 'personal_data.erase',
  'GET /employees/:employeeId/payment-terms': 'compensation.read',
  'GET /employees/:employeeId/payment-terms/applicable': 'compensation.read',
  'GET /employees/:employeeId/payment-terms/:id': 'compensation.read',
  'GET /employees/:employeeId/payment-terms/:id/history': 'compensation.read',
  'POST /employees/:employeeId/payment-terms': 'compensation.write',
  'PUT /employees/:employeeId/payment-terms/:id': 'compensation.write',
  'POST /employees/:employeeId/payment-terms/:id/versions':
    'compensation.write',
  'GET /employees/:employeeId/salary-directions': 'compensation.read',
  'POST /employees/:employeeId/salary-directions': 'compensation.write',
  'GET /specializations': 'employees.read',
  'POST /specializations': 'references.write',
  'PATCH /specializations/:id': 'references.write',
  'POST /specializations/:id/archive': 'references.write',
  'POST /specializations/:id/restore': 'references.write',
  'GET /capacity-norms': 'workload.read',
  'GET /capacity-norms/applicable': 'workload.read',
  'GET /capacity-norms/:id': 'workload.read',
  'GET /capacity-norms/:id/history': 'workload.read',
  'POST /capacity-norms/:id/versions': 'references.write',
  'POST /capacity-norms/:id/archive': 'references.write',
  'POST /capacity-norms/:id/restore': 'references.write',
  'POST /capacity-norms': 'references.write',
  'GET /finance/payroll-inputs': 'accrual.basis.read',
  'GET /finance/payroll-inputs/employees': 'accrual.basis.read',
  'POST /finance/production-payroll/runs': 'accrual.calculate',
  'GET /finance/production-payroll/runs': 'accrual.read',
  'GET /finance/production-payroll/runs/:id': 'accrual.read',
  'GET /finance/production-payroll/runs/:id/recipients': 'accrual.read',
  'GET /finance/production-payroll/runs/:id/totals': 'accrual.read',
  'GET /finance/production-payroll/runs/:id/options': 'accrual.read',
  'GET /finance/production-payroll/runs/:id/lines': 'accrual.basis.read',
  'GET /finance/production-payroll/months/:month': 'accrual.read',
  'POST /finance/production-payroll/adjustments': 'accrual.adjust',
  'POST /finance/production-payroll/adjustments/:id/cancel': 'accrual.adjust',
  'GET /finance/production-payroll/commissions/:periodId': 'accrual.basis.read',
  'PUT /finance/production-payroll/commissions/:periodId': 'accrual.calculate',
  'GET /finance/production-payroll/salaries/:employeeId/:month':
    'accrual.basis.read',
  'PUT /finance/production-payroll/salaries/:employeeId/:month':
    'accrual.calculate',
  'GET /finance/production-payroll/statements/months/:month': 'accrual.read',
  'POST /finance/production-payroll/statements': 'accrual.calculate',
  'GET /finance/production-payroll/statements/:id': 'accrual.read',
  'POST /finance/production-payroll/statements/:id/submit':
    'accrual.statement.submit',
  'POST /finance/production-payroll/statements/:id/return':
    'accrual.statement.return',
  'POST /finance/production-payroll/statements/:id/approve': 'accrual.approve',
  'POST /finance/production-payroll/statements/:id/close':
    'accrual.period.close',
  'GET /finance/production-payroll/statements/:id/carryovers':
    'accrual.basis.read',
  'GET /finance/production-payroll/statements/:id/discrepancies':
    'accrual.basis.read',
  'POST /finance/production-payroll/statements/:id/corrections':
    'accrual.adjust',
  'POST /finance/production-payroll/statements/:id/corrections/existing':
    'accrual.adjust',
  'GET /finance/production-payroll/statements/:id/export': 'accrual.export',
  'GET /finance/production-payroll/parts': 'accrual.basis.read',
  'GET /finance/production-payroll/statements/:id/versions': 'accrual.read',
  'GET /finance/production-payroll/statements/:id/events': 'accrual.read',
  'GET /finance/production-payroll/statements/:id/recipients': 'accrual.read',
  'GET /finance/production-payroll/statements/:id/totals': 'accrual.read',
  'GET /finance/production-payroll/statements/:id/options': 'accrual.read',
  'GET /finance/production-payroll/statements/:id/lines': 'accrual.basis.read',
  'GET /finance/production-payroll/statements/:id/changes':
    'accrual.basis.read',
  'GET /finance/payroll-rules': 'finance.parameters.read',
  'GET /finance/payroll-rules/effective': 'finance.parameters.read',
  'POST /finance/payroll-rules': 'finance.parameters.write',
  'PUT /finance/payroll-rules/:id': 'finance.parameters.write',
  'POST /finance/payroll-rules/:id/publish': 'finance.parameters.activate',
  'GET /finance/adwave-schemes': 'base_rates.read',
  'POST /finance/adwave-schemes': 'base_rates.write',
  'PUT /finance/adwave-schemes/:id': 'base_rates.write',
  'POST /finance/adwave-schemes/:id/publish': 'base_rates.write',
  'POST /finance/adwave-schemes/:id/archive': 'base_rates.write',
  'GET /employees/:employeeId/adwave-terms': 'compensation.read',
  'GET /employees/:employeeId/adwave-terms/proposal': 'compensation.read',
  'POST /employees/:employeeId/adwave-terms': 'compensation.write',
  'GET /project-assignments/:id/adwave-rate': 'compensation.read',
  'POST /project-assignments/:id/adwave-rate/check': 'compensation.write',
  'GET /projects/:id/adwave-rates': 'compensation.read',
  'GET /finance/adwave-rates/issues': 'compensation.read',
  'GET /project-periods/:id/adwave-calculation-input': 'compensation.read',
  'GET /project-periods/:id/adwave-facts': 'project.finance.read',
  'PUT /project-periods/:id/adwave-facts': 'project.period.write',
  'GET /project-periods/:id/adwave-quality': 'project.quality.read',
  'PUT /project-periods/:id/adwave-quality': 'project.quality.write',
  'GET /adwave-payroll/check': 'accrual.calculate',
  'POST /adwave-payroll/runs': 'accrual.calculate',
  'GET /adwave-payroll/months/:month': 'accrual.basis.read',
  'GET /adwave-payroll/refresh': 'accrual.basis.read',
  'POST /adwave-payroll/refresh/retry': 'accrual.calculate',
  'GET /adwave-payroll/runs/:id/employees': 'accrual.basis.read',
  'GET /adwave-payroll/runs/:id/employees/:employeeId': 'accrual.basis.read',
  'GET /adwave-payroll/adjustments': 'accrual.basis.read',
  'POST /adwave-payroll/adjustments': 'accrual.adjust',
  'PUT /adwave-payroll/opening-balances': 'accrual.adjust',
  'GET /adwave-payroll/statements/months/:month': 'accrual.basis.read',
  'POST /adwave-payroll/statements': 'accrual.calculate',
  'GET /adwave-payroll/statements/:id': 'accrual.basis.read',
  'GET /adwave-payroll/statements/:id/rows': 'accrual.basis.read',
  'GET /adwave-payroll/statements/:id/changes': 'accrual.basis.read',
  'GET /adwave-payroll/statements/:id/discrepancies': 'accrual.basis.read',
  'POST /adwave-payroll/statements/:id/submit': 'accrual.calculate',
  'POST /adwave-payroll/statements/:id/return': 'accrual.approve',
  'POST /adwave-payroll/statements/:id/approve': 'accrual.approve',
  'POST /adwave-payroll/statements/:id/close': 'accrual.period.close',
  'GET /adwave-payroll/statements/:id/export': 'accrual.export',
  'POST /project-assignments/:id/transfer': 'project.team.write',
  'POST /project-assignments/:id/transfer-target': 'project.target.assign',
  'GET /role-rate-cards': 'base_rates.read',
  'GET /role-rate-cards/:id': 'base_rates.read',
  'GET /role-rate-cards/:id/history': 'base_rates.read',
  'POST /role-rate-cards': 'base_rates.write',
  'POST /role-rate-cards/:id/versions': 'base_rates.write',
  'POST /role-rate-cards/:id/archive': 'base_rates.write',
  'POST /role-rate-cards/:id/restore': 'base_rates.write',
  'GET /reporting/periods': 'project.read',
  'GET /analytics/overview': 'analytics.read',
  'GET /analytics/consolidated-finance/projects/summary': 'analytics.read',
  'GET /analytics/consolidated-finance/projects': 'analytics.read',
  'GET /analytics/consolidated-finance/projects/export': 'accrual.export',
  'GET /analytics/consolidated-finance/projects/metrics/:metric':
    'analytics.read',
  'GET /analytics/consolidated-finance/projects/:periodId/metrics/:metric':
    'analytics.read',
  'GET /analytics/consolidated-finance/accruals/summary': 'analytics.read',
  'GET /analytics/consolidated-finance/accruals': 'analytics.read',
  'GET /analytics/consolidated-finance/accruals/export': 'accrual.export',
  'GET /analytics/consolidated-finance/accruals/:employeeId': 'analytics.read',
  'GET /analytics/production-finance/projects/summary': 'analytics.read',
  'GET /analytics/production-finance/projects': 'analytics.read',
  'GET /analytics/production-finance/projects/export': 'accrual.export',
  'GET /analytics/production-finance/projects/metrics/:metric':
    'analytics.read',
  'GET /analytics/adwave-finance/projects/summary': 'analytics.read',
  'GET /analytics/adwave-finance/projects': 'analytics.read',
  'GET /analytics/adwave-finance/projects/export': 'accrual.export',
  'GET /analytics/adwave-finance/projects/metrics/:metric': 'analytics.read',
  'GET /analytics/adwave-finance/projects/:periodId': 'analytics.read',
  'GET /analytics/adwave-finance/accruals/summary': 'analytics.read',
  'GET /analytics/adwave-finance/accruals': 'analytics.read',
  'GET /analytics/adwave-finance/accruals/export': 'accrual.export',
  'GET /analytics/adwave-finance/accruals/:employeeId': 'analytics.read',
  'GET /finance/invoices': 'invoice.read',
  'GET /finance/payments': 'invoice.read',
  'GET /finance/schedule': 'invoice.read',
  'GET /finance/accruals': 'accrual.read',
  'GET /finance/accruals/totals': 'accrual.read',
  'GET /finance/accruals/comparison': 'accrual.read',
  'GET /finance/accruals/export': 'accrual.export',
  'GET /finance/accrual-summary': 'accrual.read',
  'GET /finance/project-economics': 'project.finance.read',
  'GET /finance/project-economics/:periodId': 'project.finance.read',
  'GET /finance/project-economics/:periodId/costs': 'project.finance.read',
  'GET /finance/project-economics/:periodId/breakdown': 'accrual.basis.read',
  'GET /finance/accruals/:id': 'accrual.read',
  'POST /finance/accruals/:id/adjustments': 'accrual.adjust',
  'GET /employees/:employeeId/accruals': 'accrual.read',
  'POST /finance/accruals/:id/confirm-basis': 'accrual.approve',
  'GET /finance/accrual-periods': 'accrual.read',
  'GET /finance/accrual-periods/:month': 'accrual.read',
  'POST /finance/accrual-periods/:month/preview': 'accrual.calculate',
  'POST /finance/accrual-periods/:month/calculate': 'accrual.calculate',
  'POST /finance/accrual-periods/:month/confirm': 'accrual.approve',
  'POST /finance/accrual-periods/:month/reopen': 'accrual.approve',
  'POST /finance/accrual-periods/:month/close': 'accrual.period.close',
  'GET /finance/calendar/:year': 'finance.calendar.read',
  'PUT /finance/calendar/days/:date': 'finance.calendar.write',
  'POST /finance/calendar/months/:month/confirm': 'finance.calendar.write',
  'POST /finance/calendar/months/:month/unconfirm': 'finance.calendar.write',
  'GET /finance/parameter-sets': 'finance.parameters.read',
  'GET /finance/parameter-sets/:id': 'finance.parameters.read',
  'GET /finance/parameter-sets/:id/history': 'finance.parameters.read',
  'GET /finance/parameter-sets/on-date': 'finance.parameters.read',
  'POST /finance/parameter-sets': 'finance.parameters.write',
  'PATCH /finance/parameter-sets/:id': 'finance.parameters.write',
  'POST /finance/parameter-sets/:id/activate': 'finance.parameters.activate',
  'GET /documents': 'contract.read',
};

describe('Доступ к маршрутам (e2e, SEC-1)', () => {
  let t: TestApp;
  let routes: Route[];

  beforeAll(async () => {
    t = await createTestApp();
    routes = listRoutes(t.app);
  });

  afterAll(async () => {
    await t.close();
  });

  it('у каждого маршрута ровно то правило, которое ожидается', () => {
    const actual = Object.fromEntries(
      routes.map((r) => [`${r.method} ${r.path}`, describeRule(r.rule)]),
    );

    expect(actual).toEqual(EXPECTED_ACCESS);
  });

  it('без токена каждый непубличный маршрут отвечает 401', async () => {
    const statuses: Record<string, number> = {};
    const closed = routes.filter((route) => route.rule?.kind !== 'public');
    for (const route of closed) {
      const { status } = await send(t, route);
      if (status !== 401) statuses[`${route.method} ${route.path}`] = status;
    }

    expect(closed.length).toBeGreaterThan(30);
    expect(statuses).toEqual({});
  });

  it('пользователь без ролей получает 403 везде, где нужно разрешение', async () => {
    const session = await loginAs(t.server, t.prisma);
    const statuses: Record<string, number> = {};
    for (const route of routes) {
      if (route.rule?.kind !== 'permission') continue;
      const { status } = await send(t, route).set(session.auth);
      if (status !== 403) statuses[`${route.method} ${route.path}`] = status;
    }

    expect(statuses).toEqual({});
    await request(t.server).get(`${API}/auth/me`).set(session.auth).expect(200);
  });

  it.each<[Role, readonly string[]]>([
    [Role.ADMIN, []],
    [Role.CEO, ['clients', 'projects', 'documents', 'invoices', 'accruals']],
    [
      Role.OPERATIONS_DIRECTOR,
      ['clients', 'projects', 'documents', 'invoices', 'accruals'],
    ],
    [Role.SALES_HEAD, ['clients', 'documents', 'accruals']],
    [
      Role.FINANCIER,
      ['clients', 'projects', 'documents', 'invoices', 'accruals'],
    ],
    [
      Role.ACCOUNTANT,
      ['clients', 'projects', 'documents', 'invoices', 'accruals'],
    ],
    [Role.TEAM_LEAD, ['clients', 'projects']],
    [Role.OPERATIONS_MARKETER, ['clients', 'projects']],
    [Role.PERFORMER, ['clients', 'projects', 'accruals']],
    [Role.SALES, []],
    [Role.LAWYER, []],
  ])('%s открывает только свои разделы: %j', async (role, allowed) => {
    const session = await loginAs(t.server, t.prisma, role);
    const sections = {
      clients: '/clients',
      projects: '/projects',
      documents: '/documents',
      invoices: '/finance/invoices',
      accruals: '/finance/accruals',
    };

    const opened: string[] = [];
    for (const [name, path] of Object.entries(sections)) {
      const { status } = await request(t.server)
        .get(`${API}${path}`)
        .set(session.auth);
      expect([200, 403]).toContain(status);
      if (status === 200) opened.push(name);
    }

    expect(opened).toEqual(allowed);
  });

  it('справочники читают все роли, кроме закрытых, меняет опер. директор, а направления — ещё и CEO', async () => {
    const closed: readonly Role[] = [Role.SALES, Role.LAWYER];
    const writers: string[] = [];
    for (const role of Object.values(Role)) {
      const session = await loginAs(t.server, t.prisma, role);
      for (const path of [
        '/catalog/services',
        '/employees',
        '/references/work-units',
        '/references/exchange-rates',
        '/references/directions',
      ]) {
        await request(t.server)
          .get(`${API}${path}`)
          .set(session.auth)
          .expect(closed.includes(role) ? 403 : 200);
        // Пустое тело: с правом на запись — 400 (проверка полей), без него — 403
        const { status } = await request(t.server)
          .post(`${API}${path}`)
          .set(session.auth)
          .send({});
        if (status !== 403) {
          expect(status).toBe(400);
          writers.push(`${role} ${path}`);
        }
      }
    }

    expect(writers).toEqual([
      'CEO /references/directions',
      'OPERATIONS_DIRECTOR /catalog/services',
      'OPERATIONS_DIRECTOR /employees',
      'OPERATIONS_DIRECTOR /references/work-units',
      'OPERATIONS_DIRECTOR /references/exchange-rates',
      'OPERATIONS_DIRECTOR /references/directions',
    ]);
  });
});

describe('Маршрут, для которого забыли правило (e2e)', () => {
  @Controller('probe')
  class ProbeController {
    @Get('forgotten')
    forgotten() {
      return { secret: true };
    }

    @Get('open')
    @Public()
    @HttpCode(204)
    open() {}
  }

  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp({ controllers: [ProbeController] });
  });

  afterAll(async () => {
    await t.close();
  });

  it('закрыт для всех, даже если у пользователя есть все роли', async () => {
    const session = await loginAs(t.server, t.prisma, ...Object.values(Role));

    await request(t.server).get(`${API}/probe/forgotten`).expect(401);
    const response = await request(t.server)
      .get(`${API}/probe/forgotten`)
      .set(session.auth)
      .expect(403);

    expect(errorOf(response)).toMatchObject({
      code: 'FORBIDDEN',
      message: 'Недостаточно прав для этого действия',
    });
    expect(JSON.stringify(response.body)).not.toContain('secret');
  });

  it('публичный сосед в том же контроллере его не открывает', async () => {
    await request(t.server).get(`${API}/probe/open`).expect(204);
  });

  it('два правила на одном маршруте — ошибка при загрузке кода', () => {
    const declareConflict = () => {
      class Conflict {
        @Public()
        @RequirePermission('users.manage')
        route() {
          return null;
        }
      }
      return Conflict;
    };

    expect(declareConflict).toThrow(/exactly one access rule/);
  });
});
