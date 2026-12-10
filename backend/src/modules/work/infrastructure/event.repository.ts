import { eventQuery } from './event-query';
import { mapWorkParent } from './work-parent';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { Prisma } from '@prisma/client';
import { type AccessContext, eventsInScope } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { claimVersion } from '../../../platform/records';
import { pageWindow, toPage } from '../../../platform/http/page';
import type { ParticipantFields } from '../domain/event-policy';
import { EventRepository } from '../application/event.repository';
import type {
  EventRecord,
  EventFilter,
  NewEvent,
  EventMutation,
} from '../application/event.types';
import type { EventTiming } from '../domain/event-policy';
import type { WorkParent } from '../application/work-parent';
const INCLUDE = {
  participants: {
    orderBy: { id: 'asc' },
    include: {
      user: { select: { fullName: true } },
      employee: { select: { fullName: true } },
    },
  },
  project: {
    select: {
      id: true,
      dealId: true,
      clientId: true,
      directionId: true,
      name: true,
      status: true,
      direction: { select: { requiresStrategySession: true } },
    },
  },
  deal: {
    select: {
      id: true,
      clientId: true,
      directionId: true,
      title: true,
      status: true,
    },
  },
} as const;
function mapEvent(
  row: Prisma.EventGetPayload<{ include: typeof INCLUDE }>,
): EventRecord {
  const parent = mapWorkParent(row.project, row.deal);
  const participants = row.participants.map(
    ({ user, employee, ...person }) => ({
      ...person,
      // Контакт клиента без имени: его данные видят только по правам на клиента
      name: user?.fullName ?? employee?.fullName ?? null,
    }),
  );
  return { ...row, parent, participants };
}
@Injectable()
export class PrismaEventRepository extends EventRepository {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }
  async get(access: AccessContext, id: string) {
    const row = await this.txHost.tx.event.findFirst({
      where: { AND: [{ id }, eventsInScope(access)] },
      include: INCLUDE,
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return mapEvent(row);
  }
  async list(access: AccessContext, query: EventFilter) {
    const where = eventQuery(access, query);
    const [rows, total] = await Promise.all([
      this.txHost.tx.event.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
        ...pageWindow(query),
      }),
      this.txHost.tx.event.count({ where }),
    ]);
    return toPage(rows.map(mapEvent), total, query);
  }
  async create(
    access: AccessContext,
    parent: WorkParent,
    fields: NewEvent,
    timing: EventTiming,
  ) {
    const row = await this.txHost.tx.event.create({
      data: {
        type: fields.shoot ? 'SHOOT' : 'STRATEGY_SESSION',
        taskId: fields.shoot?.taskId,
        approverUserId: fields.shoot?.approverUserId,
        title: fields.title,
        allDay: timing.allDay,
        startsAt: new Date(timing.startsAt),
        endsAt: timing.endsAt ? new Date(timing.endsAt) : null,
        locationOrUrl: fields.locationOrUrl,
        projectId: parent.projectId,
        clientId: parent.clientId,
        createdById: access.userId,
        updatedById: access.userId,
      },
      include: INCLUDE,
    });
    for (const person of fields.participants ?? [])
      await this.add(row.id, parent.clientId, person);
    return this.get(access, row.id);
  }
  async change(
    access: AccessContext,
    id: string,
    version: number,
    fields: EventMutation,
  ) {
    const db = this.txHost.tx;
    const scope = eventsInScope(access);
    await claimVersion(
      {
        updateMany: ({ where, data }) =>
          db.event.updateMany({ where: { AND: [where, scope] }, data }),
        count: ({ where }) =>
          db.event.count({ where: { AND: [where, scope] } }),
      },
      id,
      version,
    );
    const data = {
      title: fields.title,
      locationOrUrl: fields.locationOrUrl,
      status: fields.status,
      approvedById: fields.approvedById,
      approvedAt: fields.approvedAt,
      cancelReason: fields.cancelReason,
      approverUserId: fields.approverUserId,
      allDay: fields.allDay,
      startsAt: fields.startsAt ? new Date(fields.startsAt) : undefined,
      endsAt:
        fields.endsAt === undefined
          ? undefined
          : fields.endsAt
            ? new Date(fields.endsAt)
            : null,
      updatedById: access.userId,
    };
    return mapEvent(
      await db.event.update({ where: { id }, data, include: INCLUDE }),
    );
  }
  async add(id: string, clientId: string, fields: ParticipantFields) {
    await this.txHost.tx.eventParticipant.create({
      data: {
        eventId: id,
        userId: fields.userId,
        employeeId: fields.employeeId,
        contactId: fields.contactId,
        clientId: fields.contactId ? clientId : null,
      },
    });
  }
  async remove(id: string, participantId: string) {
    const result = await this.txHost.tx.eventParticipant.deleteMany({
      where: { id: participantId, eventId: id },
    });
    if (!result.count) throw new DomainError('NOT_FOUND');
  }
  async byId(id: string) {
    return mapEvent(
      await this.txHost.tx.event.findUniqueOrThrow({
        where: { id },
        include: INCLUDE,
      }),
    );
  }
  async cancelShoot(id: string, reason: string, actorId: string) {
    return mapEvent(
      await this.txHost.tx.event.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          cancelReason: reason,
          updatedById: actorId,
          version: { increment: 1 },
        },
        include: INCLUDE,
      }),
    );
  }
  shootOf(taskId: string) {
    return this.txHost.tx.event.findFirst({
      where: { taskId, status: { in: ['PLANNED', 'CONFIRMED'] } },
      select: { id: true, status: true, clientId: true },
    });
  }
  async ensure(id: string, clientId: string, fields: ParticipantFields) {
    const found = await this.txHost.tx.eventParticipant.count({
      where: {
        eventId: id,
        userId: fields.userId ?? null,
        employeeId: fields.employeeId ?? null,
        contactId: fields.contactId ?? null,
      },
    });
    if (!found) await this.add(id, clientId, fields);
  }
  async contact(clientId: string, id: string) {
    if (
      !(await this.txHost.tx.clientContact.count({
        where: { id, clientId, isActive: true, anonymizedAt: null },
      }))
    )
      throw new DomainError('EVENT_PARTICIPANT_INVALID');
  }
}
