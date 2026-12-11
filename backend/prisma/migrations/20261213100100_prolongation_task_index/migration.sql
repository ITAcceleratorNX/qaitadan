-- Одна автозадача «Подготовить отчёт и созвон» на период (ТЗ §4.1): повторный запуск
-- проверки, перезапуск сервиса и конкурентные запросы не создают дублей.
-- Задачи этого типа раньше не создавались автоматически; дубли в базе остановят индекс.
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS uq_tasks_prolongation_report
  ON tasks (project_period_id) WHERE type = 'PROLONGATION_REPORT';
