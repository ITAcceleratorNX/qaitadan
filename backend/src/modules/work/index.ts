// Публичный API модуля (§4.2 плана): другие модули импортируют только отсюда.
export { WorkModule } from './work.module';

// Фоновая проверка пролонгаций: её запускают e2e-тесты и наблюдение.
export { ProlongationTasks } from './application/prolongation-tasks';
