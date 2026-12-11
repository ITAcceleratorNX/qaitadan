import type { PrismaClient } from '@prisma/client';

type DemoTask = {
  readonly title: string;
  readonly description: string;
  readonly dueAt: Date;
  /** Исполнитель уже взял задачу в работу */
  readonly started?: boolean;
  readonly submission: {
    readonly result: string;
    readonly links: readonly string[];
  } | null;
};

/** Задачи демо-проекта Adwave монтажёру: одна назначена, одна сдана на проверку (ADR-28). */
export const DEMO_TASKS: readonly DemoTask[] = [
  {
    title: 'Подготовить 3 креатива для запуска',
    description: 'Форматы 1:1 и 9:16, тексты — из брифа клиента.',
    dueAt: new Date('2026-12-18T13:00:00Z'),
    submission: null,
  },
  {
    title: 'Баннеры для ретаргетинга',
    description: 'Два варианта, A/B-тест на первой неделе.',
    dueAt: new Date('2026-12-12T13:00:00Z'),
    submission: {
      result: 'Готовы оба варианта, исходники в папке проекта.',
      links: ['https://drive.example.com/adwave/banners'],
    },
  },
];

/** Задачи проекта Qaitadan SMM-специалисту от опер. директора: доска «Поставленные мной» */
export const DEMO_SMM_TASKS: readonly DemoTask[] = [
  {
    title: 'Контент-план на январь',
    description: '12 постов и 20 сторис, согласовать темы с клиентом до 25.12.',
    dueAt: new Date('2026-12-23T13:00:00Z'),
    submission: null,
  },
  {
    title: 'Сторис к акции 12.12',
    description: 'Серия из 5 сторис с промокодом, выход утром 12 декабря.',
    dueAt: new Date('2026-12-11T13:00:00Z'),
    started: true,
    submission: null,
  },
  {
    title: 'Отчёт по охватам за ноябрь',
    description: 'Охваты, вовлечённость, лучшие публикации — одной страницей.',
    dueAt: new Date('2026-12-09T13:00:00Z'),
    submission: {
      result: 'Отчёт готов: охват +34 % к октябрю, три лучших поста — рилс.',
      links: ['https://drive.example.com/qaitadan/report-november'],
    },
  },
];

/**
 * Демо-задачи постановщика-тимлида исполнителю проекта: видно доску, карточку, версию
 * результата и ленту. Учитываемые объёмы показывает проект, запущенный подписанием
 * договора, — у демо-проекта из каталога нет позиций с единицей работ.
 * Только создаёт недостающее: задача ищется по проекту и названию.
 */
export async function ensureDemoTasks(
  prisma: PrismaClient,
  refs: {
    projectId: string;
    assignerUserId: string;
    employeeId: string;
    employeeUserId: string;
  },
  tasks: readonly DemoTask[] = DEMO_TASKS,
) {
  for (const demo of tasks) {
    const existing = await prisma.task.findFirst({
      where: { projectId: refs.projectId, title: demo.title },
    });
    if (existing) continue;
    await prisma.$transaction(async (tx) => {
      const created = new Date('2026-12-02T08:00:00Z');
      const task = await tx.task.create({
        data: {
          title: demo.title,
          description: demo.description,
          projectId: refs.projectId,
          assignerUserId: refs.assignerUserId,
          assigneeEmployeeId: refs.employeeId,
          dueAt: demo.dueAt,
          createdById: refs.assignerUserId,
          updatedById: refs.assignerUserId,
        },
      });
      await tx.taskStatusHistory.create({
        data: {
          taskId: task.id,
          seqNo: 1,
          fromStatus: null,
          toStatus: 'ASSIGNED',
          changedById: refs.assignerUserId,
          changedAt: created,
        },
      });
      if (!demo.submission && !demo.started) return;
      const submitted = new Date('2026-12-05T10:00:00Z');
      // История должна совпадать со статусом задачи: запись — сразу после перехода
      await tx.task.update({
        where: { id: task.id },
        data: { status: 'IN_PROGRESS', updatedById: refs.employeeUserId },
      });
      await tx.taskStatusHistory.create({
        data: {
          taskId: task.id,
          seqNo: 2,
          fromStatus: 'ASSIGNED',
          toStatus: 'IN_PROGRESS',
          changedById: refs.employeeUserId,
          changedAt: submitted,
        },
      });
      if (!demo.submission) return;
      await tx.task.update({
        where: { id: task.id },
        data: { status: 'ON_REVIEW', submittedAt: submitted },
      });
      const version = await tx.taskSubmission.create({
        data: {
          taskId: task.id,
          seqNo: 1,
          employeeId: refs.employeeId,
          submittedById: refs.employeeUserId,
          submittedAt: submitted,
          result: demo.submission.result,
          links: [...demo.submission.links],
          quantity: '0',
        },
      });
      await tx.taskStatusHistory.create({
        data: {
          taskId: task.id,
          seqNo: 3,
          fromStatus: 'IN_PROGRESS',
          toStatus: 'ON_REVIEW',
          changedById: refs.employeeUserId,
          changedAt: submitted,
          submissionId: version.id,
        },
      });
    });
  }
}
