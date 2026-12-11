// Публичный API модуля (§4.2 плана): другие модули импортируют только отсюда.
export { ProjectsModule } from './projects.module';

export {
  ProjectWorkFacade,
  type WorkProject,
} from './application/project-work.facade';

export { ContractLaunchProcessor } from './application/contract-launch.processor';

export {
  StrategySessionHook,
  type StrategySessionListener,
} from './application/strategy-session-hook';
export type { StrategySessionRecord } from './application/strategy-session.types';
export {
  ProlongationHook,
  type ProlongationListener,
} from './application/prolongation-hook';
export {
  PROLONGATION_TASK_LEAD_DAYS,
  type ProlongationState,
} from './application/prolongation-state';
