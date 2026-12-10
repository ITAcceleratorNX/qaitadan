// Публичный API модуля (§4.2 плана): другие модули импортируют только отсюда.
export { ProjectsModule } from './projects.module';

export {
  ProjectWorkFacade,
  type WorkProject,
} from './application/project-work.facade';

export { ContractLaunchProcessor } from './application/contract-launch.processor';
