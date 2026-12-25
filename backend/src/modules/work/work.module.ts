import { Module } from '@nestjs/common';
import { DirectoryModule } from '../directory';
import { ProjectsModule } from '../projects';
import { SalesModule } from '../sales';
import { FinanceModule } from '../finance';
import { TasksController } from './api/tasks.controller';
import { TaskQueriesController } from './api/task-queries.controller';
import { EventsController } from './api/events.controller';
import { ChannelsController } from './api/channels.controller';
import { TaskRepository } from './application/task.repository';
import { EventRepository } from './application/event.repository';
import { ChannelRepository } from './application/channel.repository';
import { CreateTaskUseCase } from './application/create-task.use-case';
import { TaskActionsService } from './application/task-actions.service';
import { TaskEditService } from './application/task-edit.service';
import { TaskShootService } from './application/task-shoot.service';
import { StrategySessionTasks } from './application/strategy-session-tasks';
import { StrategyTaskStore } from './application/strategy-task.store';
import { PrismaStrategyTaskStore } from './infrastructure/strategy-task.store';
import { ProlongationTasks } from './application/prolongation-tasks';
import { ProlongationTaskStore } from './application/prolongation-task.store';
import { PrismaProlongationTaskStore } from './infrastructure/prolongation-task.store';
import { TaskShootsController } from './api/task-shoots.controller';
import { TaskOptionsQuery } from './application/task-options.query';
import { TaskFilesService } from './application/task-files.service';
import { TaskCommentsService } from './application/task-comments.service';
import { ReassignTaskUseCase } from './application/reassign-task.use-case';
import { TaskTimeline } from './application/task-timeline';
import { WorkloadQuery } from './application/workload.query';
import { AccrualBases } from './application/accrual-bases';
import { PrismaAccrualBases } from './infrastructure/accrual-bases.reader';
import { WorkloadController } from './api/workload.controller';
import { TaskMaterialsController } from './api/task-materials.controller';
import { PrivateFilesModule } from '../../platform/files/private-files.module';
import { WorkMetrics } from './application/work-metrics';
import { TransferTaskUseCase } from './application/transfer-task.use-case';
import { TaskTakeover } from './application/task-takeover';
import { TaskLocks } from './application/task-locks';
import { TaskAudit } from './application/task-audit';
import { WorkParents } from './application/work-parent';
import { EventsService } from './application/events.service';
import { EventParticipants } from './application/event-participants';
import { ChannelsService } from './application/channels.service';
import { PrismaTaskRepository } from './infrastructure/task.repository';
import { PrismaEventRepository } from './infrastructure/event.repository';
import { PrismaChannelRepository } from './infrastructure/channel.repository';
import { TaskReader } from './infrastructure/task-reader';
import { TaskWriter } from './infrastructure/task-writer';
@Module({
  imports: [
    DirectoryModule,
    ProjectsModule,
    SalesModule,
    FinanceModule,
    PrivateFilesModule,
  ],
  controllers: [
    TasksController,
    TaskQueriesController,
    TaskMaterialsController,
    TaskShootsController,
    WorkloadController,
    EventsController,
    ChannelsController,
  ],
  providers: [
    CreateTaskUseCase,
    TaskActionsService,
    TaskEditService,
    TaskShootService,
    StrategySessionTasks,
    { provide: StrategyTaskStore, useClass: PrismaStrategyTaskStore },
    ProlongationTasks,
    { provide: ProlongationTaskStore, useClass: PrismaProlongationTaskStore },
    TaskOptionsQuery,
    TaskFilesService,
    TaskCommentsService,
    ReassignTaskUseCase,
    TaskTimeline,
    WorkloadQuery,
    { provide: AccrualBases, useClass: PrismaAccrualBases },
    WorkMetrics,
    TransferTaskUseCase,
    TaskTakeover,
    TaskLocks,
    TaskAudit,
    WorkParents,
    EventsService,
    EventParticipants,
    ChannelsService,
    TaskReader,
    TaskWriter,
    { provide: TaskRepository, useClass: PrismaTaskRepository },
    { provide: EventRepository, useClass: PrismaEventRepository },
    { provide: ChannelRepository, useClass: PrismaChannelRepository },
  ],
})
export class WorkModule {}
