import { P } from './permissions';
import {
  type AccessResource,
  READ,
  WRITE,
  needs,
  resource,
  single,
} from './access-levels';

/** Ресурсы каталога: продажи, договоры и проекты. */
export const SALES_RESOURCES: readonly AccessResource[] = [
  // ─── Продажи ───────────────────────────────────────────────────────────────
  resource('clients', 'SALES', 'Клиенты', [
    {
      code: 'MINIMAL',
      name: 'Только название',
      adds: [P.CLIENT_MINIMAL_READ],
      scopes: ['ALL', 'RESPONSIBLE', 'ASSIGNED'],
    },
    { code: 'READ', name: READ, adds: [P.CLIENT_READ] },
    {
      code: 'WRITE',
      name: WRITE,
      adds: [P.CLIENT_WRITE],
      scopes: ['ALL', 'RESPONSIBLE'],
      sensitive: true,
    },
  ]),
  single(
    'client_requisites',
    'SALES',
    'Реквизиты клиентов',
    {
      name: READ,
      adds: [P.CLIENT_REQUISITES_READ],
      scopes: ['ALL', 'RESPONSIBLE'],
      sensitive: true,
    },
    [needs('clients', 'MINIMAL')],
  ),
  resource('deals', 'SALES', 'Сделки и КП', [
    {
      code: 'AMOUNT',
      name: 'Только сумма',
      adds: [P.DEAL_AMOUNT_READ],
      scopes: ['ALL', 'RESPONSIBLE'],
      sensitive: true,
    },
    { code: 'READ', name: READ, adds: [P.DEAL_READ] },
    {
      code: 'WRITE',
      name: 'Чтение и запись, ответственный за сделку',
      adds: [P.DEAL_WRITE],
    },
  ]),
  single(
    'deal_finance',
    'SALES',
    'Себестоимость и маржа сделки',
    {
      name: READ,
      adds: [P.DEAL_FINANCE_READ],
      scopes: ['ALL', 'RESPONSIBLE'],
      sensitive: true,
    },
    [needs('deals', 'READ')],
  ),
  single(
    'deal_reassign',
    'SALES',
    'Смена ответственного за сделку',
    { adds: [P.DEAL_REASSIGN], scopes: ['ALL'], sensitive: true },
    [needs('deals', 'READ')],
  ),
  single('deal_tasks', 'SALES', 'Задачи по сделкам', {
    name: READ,
    adds: [P.DEAL_TASK_READ],
    scopes: ['ALL', 'PARTICIPANT'],
  }),

  // ─── Договоры ──────────────────────────────────────────────────────────────
  resource('contracts', 'CONTRACTS', 'Договоры', [
    {
      code: 'SCOPE',
      name: 'Только объёмы работ',
      adds: [P.CONTRACT_SCOPE_READ],
      scopes: ['ALL', 'RESPONSIBLE', 'ASSIGNED'],
    },
    {
      code: 'READ',
      name: READ,
      adds: [P.CONTRACT_READ],
      scopes: ['ALL', 'RESPONSIBLE'],
      sensitive: true,
    },
    { code: 'WRITE', name: WRITE, adds: [P.CONTRACT_WRITE], scopes: ['ALL'] },
  ]),
  single(
    'contract_registration',
    'CONTRACTS',
    'Номер и подписание договора',
    {
      adds: [P.CONTRACT_NUMBER_WRITE, P.CONTRACT_SIGN],
      scopes: ['ALL'],
      sensitive: true,
    },
    [needs('contracts', 'READ')],
  ),
  single(
    'contract_approval',
    'CONTRACTS',
    'Согласование договора',
    { adds: [P.CONTRACT_APPROVE], scopes: ['ALL'], sensitive: true },
    [needs('contracts', 'READ')],
  ),

  resource('document_templates', 'CONTRACTS', 'Шаблоны документов', [
    {
      code: 'READ',
      name: READ,
      adds: [P.DOCUMENT_TEMPLATES_READ],
      sensitive: true,
      scopes: ['ALL'],
    },
    {
      code: 'WRITE',
      name: WRITE,
      adds: [P.DOCUMENT_TEMPLATES_WRITE],
      sensitive: true,
    },
  ]),

  // ─── Проекты ───────────────────────────────────────────────────────────────
  resource('projects', 'PROJECTS', 'Проекты', [
    {
      code: 'LINK',
      name: 'Только ссылка для учёта',
      adds: [P.PROJECT_LINK_READ],
      scopes: ['ALL', 'ASSIGNED'],
    },
    { code: 'READ', name: READ, adds: [P.PROJECT_READ] },
    {
      code: 'WRITE',
      name: WRITE,
      adds: [P.PROJECT_WRITE],
      scopes: ['ALL'],
      sensitive: true,
    },
  ]),
  single(
    'project_launch',
    'PROJECTS',
    'Создание проектов и передача тимлидам',
    {
      adds: [P.PROJECT_CREATE, P.PROJECT_HANDOVER],
      scopes: ['ALL'],
      sensitive: true,
    },
    [needs('projects', 'READ')],
  ),
  resource(
    'project_distribution',
    'PROJECTS',
    'Распределение переданных проектов',
    [
      {
        code: 'READ',
        name: READ,
        adds: [P.PROJECT_DISTRIBUTION_READ],
        scopes: ['ALL'],
      },
      {
        code: 'WRITE',
        name: 'Чтение и назначение таргетолога',
        adds: [P.PROJECT_TARGET_ASSIGN],
      },
    ],
  ),
  resource(
    'project_scope',
    'PROJECTS',
    'Объёмы работ проекта',
    [
      {
        code: 'OWN',
        name: 'Только свои',
        adds: [P.PROJECT_SCOPE_READ],
        scopes: ['ALL', 'ASSIGNED'],
      },
      { code: 'FULL', name: 'Все объёмы', adds: [P.PROJECT_SCOPE_ALL_READ] },
      {
        code: 'ASSIGN',
        name: 'Все объёмы и распределение',
        adds: [P.PROJECT_SCOPE_ASSIGN],
        scopes: ['ALL'],
        sensitive: true,
      },
    ],
    [needs('projects', 'LINK')],
  ),
  single(
    'project_team',
    'PROJECTS',
    'Команда проекта',
    { adds: [P.PROJECT_TEAM_WRITE], scopes: ['ALL'], sensitive: true },
    [needs('projects', 'READ')],
  ),
  resource('preliminary_team', 'PROJECTS', 'Предподбор команды', [
    {
      code: 'READ',
      name: READ,
      adds: [P.PRELIMINARY_TEAM_READ],
      scopes: ['ALL'],
      sensitive: true,
    },
    { code: 'WRITE', name: WRITE, adds: [P.PRELIMINARY_TEAM_WRITE] },
  ]),
  // Оценку ведёт ответственный за проект; денежный результат — отдельное право на начисления
  resource('project_quality', 'PROJECTS', 'Оценка качества команды', [
    {
      code: 'READ',
      name: READ,
      adds: [P.PROJECT_QUALITY_READ],
      scopes: ['ALL', 'RESPONSIBLE'],
    },
    { code: 'WRITE', name: WRITE, adds: [P.PROJECT_QUALITY_WRITE] },
  ]),
  single('project_periods', 'PROJECTS', 'Периоды проекта', {
    name: 'Изменение',
    adds: [P.PROJECT_PERIOD_WRITE],
    scopes: ['ALL', 'RESPONSIBLE'],
  }),
  resource(
    'prolongation',
    'PROJECTS',
    'Пролонгация',
    [
      {
        code: 'READ',
        name: READ,
        adds: [P.PROLONGATION_READ],
        scopes: ['ALL', 'ASSIGNED'],
      },
      { code: 'WRITE', name: WRITE, adds: [P.PROLONGATION_WRITE] },
    ],
    [needs('projects', 'READ')],
  ),
  single(
    'project_finance',
    'PROJECTS',
    'Маржа проекта',
    {
      name: READ,
      adds: [P.PROJECT_FINANCE_READ],
      scopes: ['ALL'],
      sensitive: true,
    },
    [needs('projects', 'READ')],
  ),
];
