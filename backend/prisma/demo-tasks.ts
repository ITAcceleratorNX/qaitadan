import type { PrismaClient } from '@prisma/client';

/** Задачи демо-проекта Adwave монтажёру: одна назначена, одна сдана на проверку (ADR-28). */
const DEMO_TASKS = [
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
] as const;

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
) {
  for (const demo of DEMO_TASKS) {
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
      if (!demo.submission) return;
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
