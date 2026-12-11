import {
  type ClientType,
  type DealNoteKind,
  type DealStage,
  type EventType,
  type PrismaClient,
} from '@prisma/client';

/**
 * Демо-продажи для показа воронки, клиентов и календаря: синтетические клиенты
 * и контакты, сделки на разных этапах с историей переходов и журналом, два отказа,
 * встречи и созвоны на ближайшие дни. Все имена, телефоны и адреса выдуманы.
 * Только создаёт недостающее: клиент ищется по названию, сделка — по клиенту и названию.
 */

const STAGES: readonly DealStage[] = [
  'NEW_LEAD',
  'QUALIFICATION',
  'FIRST_CALL',
  'PROJECT_CALCULATION',
  'INDIVIDUAL_PROPOSAL',
  'SECOND_CALL',
];

type DemoDeal = {
  title: string;
  stage: DealStage;
  direction: 'QAITADAN' | 'ADWAVE' | null;
  amount: string | null;
  expectedCloseOn: string | null;
  /** Ответственный: РОП или опер. директор */
  responsible: 'sales' | 'ops';
  /** Отказ на текущем этапе: код причины и комментарий */
  lost?: { reason: string; comment: string };
  notes?: readonly { kind: DealNoteKind; text: string }[];
};

type DemoClient = {
  name: string;
  type: ClientType;
  legalName?: string;
  notes?: string;
  contact: { fullName: string; position: string; phone: string; email: string };
  deals: readonly DemoDeal[];
};

const DEMO_CLIENTS: readonly DemoClient[] = [
  {
    name: 'Кофейня «Арома»',
    type: 'SOLE_PROPRIETOR',
    legalName: 'ИП Серикова А. Б.',
    contact: {
      fullName: 'Алия Серикова',
      position: 'Владелец',
      phone: '+7 700 100 00 01',
      email: 'aliya@aroma.example.com',
    },
    deals: [
      {
        title: 'SMM для новой точки',
        stage: 'NEW_LEAD',
        direction: null,
        amount: null,
        expectedCloseOn: null,
        responsible: 'sales',
        notes: [
          {
            kind: 'NEED',
            text: 'Открывают вторую кофейню в январе, нужен Instagram с нуля.',
          },
        ],
      },
    ],
  },
  {
    name: 'Салон красоты «Ару»',
    type: 'SOLE_PROPRIETOR',
    contact: {
      fullName: 'Дильназ Ахметова',
      position: 'Управляющая',
      phone: '+7 700 100 00 02',
      email: 'dilnaz@aru.example.com',
    },
    deals: [
      {
        title: 'Таргет на онлайн-запись',
        stage: 'NEW_LEAD',
        direction: 'ADWAVE',
        amount: '300000.00',
        expectedCloseOn: '2026-12-25',
        responsible: 'sales',
      },
    ],
  },
  {
    name: 'Фитнес-клуб «Тау»',
    type: 'LEGAL_ENTITY',
    legalName: 'ТОО «Тау Фитнес»',
    contact: {
      fullName: 'Ерболат Касымов',
      position: 'Маркетолог',
      phone: '+7 700 100 00 03',
      email: 'erbolat@tau.example.com',
    },
    deals: [
      {
        title: 'Продажи абонементов к Новому году',
        stage: 'QUALIFICATION',
        direction: 'ADWAVE',
        amount: '450000.00',
        expectedCloseOn: '2026-12-20',
        responsible: 'sales',
        notes: [
          {
            kind: 'NEED',
            text: 'Цель — 150 годовых абонементов до 31 декабря.',
          },
          {
            kind: 'COMMUNICATION',
            text: 'Прислали прошлые отчёты по рекламе, CPL около 2 500 ₸.',
          },
        ],
      },
    ],
  },
  {
    name: 'Магазин «Бала Әлемі»',
    type: 'LEGAL_ENTITY',
    legalName: 'ТОО «Бала Әлемі»',
    contact: {
      fullName: 'Гаухар Нуржанова',
      position: 'Директор по маркетингу',
      phone: '+7 700 100 00 04',
      email: 'gaukhar@bala.example.com',
    },
    deals: [
      {
        title: 'Ведение Instagram и TikTok',
        stage: 'QUALIFICATION',
        direction: 'QAITADAN',
        amount: '520000.00',
        expectedCloseOn: '2027-01-15',
        responsible: 'ops',
      },
      {
        title: 'Контекстная реклама каталога',
        stage: 'QUALIFICATION',
        direction: 'ADWAVE',
        amount: '250000.00',
        expectedCloseOn: null,
        responsible: 'sales',
        lost: {
          reason: 'NO_RESPONSE',
          comment: 'Три попытки связаться за две недели, ответа нет.',
        },
      },
    ],
  },
  {
    name: 'Клиника «Денсаулық Плюс»',
    type: 'LEGAL_ENTITY',
    legalName: 'ТОО «Денсаулық Плюс»',
    notes: 'Реклама медицинских услуг — только с проверкой юриста клиента.',
    contact: {
      fullName: 'Марат Есенов',
      position: 'Генеральный директор',
      phone: '+7 700 100 00 05',
      email: 'marat@densaulyq.example.com',
    },
    deals: [
      {
        title: 'Комплексный маркетинг клиники',
        stage: 'FIRST_CALL',
        direction: 'QAITADAN',
        amount: '900000.00',
        expectedCloseOn: '2027-01-10',
        responsible: 'sales',
        notes: [
          {
            kind: 'NEED',
            text: 'Нужны SMM, съёмка врачей и запуск рекламы на 3 направления.',
          },
        ],
      },
    ],
  },
  {
    name: 'Ресторан «Шаңырақ»',
    type: 'LEGAL_ENTITY',
    legalName: 'ТОО «Шаңырақ Гастро»',
    contact: {
      fullName: 'Асель Жумабаева',
      position: 'Шеф-менеджер',
      phone: '+7 700 100 00 06',
      email: 'asel@shanyraq.example.com',
    },
    deals: [
      {
        title: 'Съёмка контента для нового меню',
        stage: 'FIRST_CALL',
        direction: 'QAITADAN',
        amount: '350000.00',
        expectedCloseOn: '2026-12-22',
        responsible: 'ops',
      },
      {
        title: 'Реклама доставки',
        stage: 'FIRST_CALL',
        direction: 'ADWAVE',
        amount: '400000.00',
        expectedCloseOn: null,
        responsible: 'sales',
        lost: {
          reason: 'TOO_EXPENSIVE',
          comment: 'Бюджет клиента — до 200 000 ₸ в месяц вместе с рекламой.',
        },
      },
    ],
  },
  {
    name: 'Автосалон «Нұр Моторс»',
    type: 'LEGAL_ENTITY',
    legalName: 'ТОО «Нұр Моторс Алматы»',
    contact: {
      fullName: 'Руслан Абдрахманов',
      position: 'Руководитель отдела продаж',
      phone: '+7 700 100 00 07',
      email: 'ruslan@nurmotors.example.com',
    },
    deals: [
      {
        title: 'Лидогенерация на тест-драйвы',
        stage: 'PROJECT_CALCULATION',
        direction: 'ADWAVE',
        amount: '1200000.00',
        expectedCloseOn: '2026-12-28',
        responsible: 'sales',
        notes: [
          {
            kind: 'NEED',
            text: '80 заявок на тест-драйв в месяц по двум моделям.',
          },
          {
            kind: 'EXTERNAL_DATA',
            text: 'Средний чек — 14,5 млн ₸, конверсия тест-драйва в покупку — 18 %.',
          },
        ],
      },
    ],
  },
  {
    name: 'Онлайн-школа «Білім Up»',
    type: 'LEGAL_ENTITY',
    legalName: 'ТОО «Білім Ап»',
    contact: {
      fullName: 'Айжан Темирова',
      position: 'Продюсер',
      phone: '+7 700 100 00 08',
      email: 'aizhan@bilimup.example.com',
    },
    deals: [
      {
        title: 'Запуск курса: таргет и автоворонка',
        stage: 'PROJECT_CALCULATION',
        direction: 'ADWAVE',
        amount: '780000.00',
        expectedCloseOn: '2027-01-20',
        responsible: 'ops',
      },
    ],
  },
  {
    name: 'ЖК «ЭкоСити»',
    type: 'LEGAL_ENTITY',
    legalName: 'ТОО «ЭкоСтрой Алматы»',
    contact: {
      fullName: 'Ольга Ким',
      position: 'Директор по маркетингу',
      phone: '+7 700 100 00 09',
      email: 'olga@ecocity.example.com',
    },
    deals: [
      {
        title: 'Медиа жилого комплекса',
        stage: 'INDIVIDUAL_PROPOSAL',
        direction: 'QAITADAN',
        amount: '1500000.00',
        expectedCloseOn: '2026-12-30',
        responsible: 'sales',
        notes: [
          {
            kind: 'COMMUNICATION',
            text: 'Готовим индивидуальное КП: SMM, съёмка хода стройки, отчёт раз в месяц.',
          },
        ],
      },
    ],
  },
  {
    name: 'Агрохолдинг «Алтын Дала»',
    type: 'LEGAL_ENTITY',
    legalName: 'ТОО «Алтын Дала Агро»',
    contact: {
      fullName: 'Нурсултан Бекжанов',
      position: 'Коммерческий директор',
      phone: '+7 700 100 00 10',
      email: 'nursultan@altyndala.example.com',
    },
    deals: [
      {
        title: 'SMM для экспортного бренда',
        stage: 'SECOND_CALL',
        direction: 'QAITADAN',
        amount: '650000.00',
        expectedCloseOn: '2026-12-24',
        responsible: 'sales',
        notes: [
          {
            kind: 'COMMENT',
            text: 'Клиент сравнивает с ещё одним агентством, решение — после второго созвона.',
          },
        ],
      },
    ],
  },
];

/** Встречи и созвоны ближайших дней: время — по Алматы (UTC+5) */
const DEMO_EVENTS: readonly {
  deal: string;
  type: EventType;
  title: string;
  startsAt: string;
  minutes: number;
  location?: string;
  withOps: boolean;
}[] = [
  {
    deal: 'SMM для экспортного бренда',
    type: 'CALL',
    title: 'Второй созвон: Алтын Дала',
    startsAt: '2026-12-11T16:00:00+05:00',
    minutes: 45,
    location: 'https://meet.example.com/altyn-dala',
    withOps: true,
  },
  {
    deal: 'Комплексный маркетинг клиники',
    type: 'CALL',
    title: 'Первый созвон: Денсаулық Плюс',
    startsAt: '2026-12-14T10:00:00+05:00',
    minutes: 30,
    location: 'https://meet.example.com/densaulyq',
    withOps: false,
  },
  {
    deal: 'Лидогенерация на тест-драйвы',
    type: 'MEETING',
    title: 'Встреча в шоуруме Нұр Моторс',
    startsAt: '2026-12-15T15:00:00+05:00',
    minutes: 60,
    location: 'Алматы, пр. Аль-Фараби, 77',
    withOps: true,
  },
  {
    deal: 'Продажи абонементов к Новому году',
    type: 'CALL',
    title: 'Квалификация: фитнес-клуб «Тау»',
    startsAt: '2026-12-16T12:00:00+05:00',
    minutes: 30,
    withOps: false,
  },
  {
    deal: 'Медиа жилого комплекса',
    type: 'MEETING',
    title: 'Презентация КП: ЖК «ЭкоСити»',
    startsAt: '2026-12-17T11:00:00+05:00',
    minutes: 90,
    location: 'Офис Qaitadan, переговорная',
    withOps: true,
  },
];

const DAY = 24 * 60 * 60 * 1000;

export async function ensureDemoSales(
  prisma: PrismaClient,
  users: { salesId: string; opsId: string },
) {
  const directions = new Map(
    (await prisma.direction.findMany()).map((d) => [d.code, d.id]),
  );
  const reasons = new Map(
    (await prisma.dealLossReason.findMany()).map((r) => [r.code, r.id]),
  );
  const responsibleId = (who: DemoDeal['responsible']) =>
    who === 'sales' ? users.salesId : users.opsId;

  let created = new Date('2026-11-16T05:00:00Z').getTime();
  for (const demo of DEMO_CLIENTS) {
    const existing = await prisma.client.findFirst({
      where: { name: demo.name },
    });
    if (existing) continue;
    await prisma.$transaction(async (tx) => {
      const client = await tx.client.create({
        data: {
          name: demo.name,
          type: demo.type,
          legalName: demo.legalName,
          notes: demo.notes,
          createdById: users.salesId,
          updatedById: users.salesId,
          contacts: {
            create: {
              ...demo.contact,
              isPrimary: true,
              createdById: users.salesId,
              updatedById: users.salesId,
            },
          },
        },
        include: { contacts: true },
      });
      const contactId = client.contacts[0]?.id;
      for (const deal of demo.deals) {
        created += DAY;
        const reached = STAGES.indexOf(deal.stage);
        const lostAt = deal.lost
          ? new Date(created + (reached + 2) * DAY)
          : null;
        const changedById = responsibleId(deal.responsible);
        const row = await tx.deal.create({
          data: {
            title: deal.title,
            clientId: client.id,
            contactId,
            responsibleUserId: changedById,
            directionId: deal.direction
              ? directions.get(deal.direction)
              : undefined,
            stage: deal.stage,
            status: deal.lost ? 'LOST' : 'OPEN',
            amount: deal.amount,
            expectedCloseOn: deal.expectedCloseOn
              ? new Date(deal.expectedCloseOn)
              : undefined,
            lostReasonId: deal.lost ? reasons.get(deal.lost.reason) : undefined,
            lostComment: deal.lost?.comment,
            lostAt,
            createdById: changedById,
            updatedById: changedById,
            createdAt: new Date(created),
          },
        });
        // История: путь по этапам до текущего, у отказа — последний переход в LOST
        await tx.dealStageHistory.createMany({
          data: [
            ...STAGES.slice(0, reached + 1).map((stage, index) => ({
              dealId: row.id,
              fromStage: index === 0 ? null : STAGES[index - 1],
              toStage: stage,
              fromStatus: index === 0 ? null : ('OPEN' as const),
              toStatus: 'OPEN' as const,
              changedById,
              changedAt: new Date(created + index * DAY),
            })),
            ...(deal.lost && lostAt
              ? [
                  {
                    dealId: row.id,
                    fromStage: deal.stage,
                    toStage: deal.stage,
                    fromStatus: 'OPEN' as const,
                    toStatus: 'LOST' as const,
                    changedById,
                    changedAt: lostAt,
                    comment: deal.lost.comment,
                  },
                ]
              : []),
          ],
        });
        if (deal.notes?.length)
          await tx.dealNote.createMany({
            data: deal.notes.map((note, index) => ({
              dealId: row.id,
              kind: note.kind,
              stage: deal.stage,
              text: note.text,
              createdById: changedById,
              createdAt: new Date(created + (reached + index) * DAY),
            })),
          });
        for (const event of DEMO_EVENTS.filter((e) => e.deal === deal.title)) {
          const startsAt = new Date(event.startsAt);
          await tx.event.create({
            data: {
              type: event.type,
              title: event.title,
              dealId: row.id,
              clientId: client.id,
              startsAt,
              endsAt: new Date(startsAt.getTime() + event.minutes * 60_000),
              locationOrUrl: event.location,
              createdById: changedById,
              updatedById: changedById,
              participants: {
                create: [
                  { userId: users.salesId },
                  ...(event.withOps ? [{ userId: users.opsId }] : []),
                ],
              },
              contactParticipants: contactId
                ? { create: { contactId } }
                : undefined,
            },
          });
        }
      }
    });
  }
}
