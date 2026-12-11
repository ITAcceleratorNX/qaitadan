SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Пролонгация (ТЗ «Пролонгация и аналитика» §4): подготовка отчёта и созвон по периоду.
-- Одна строка на период; итог («Продлён»/«Не продлён») остаётся в project_periods.
-- Историю правок хранит audit_log, поэтому строка обновляется на месте с версией.
CREATE TABLE period_prolongations (
  period_id uuid PRIMARY KEY,
  report_ready boolean NOT NULL DEFAULT false,
  report_comment varchar(2000),
  report_url varchar(500),
  call_at timestamptz(3),
  call_event_id uuid,
  call_held boolean NOT NULL DEFAULT false,
  call_summary varchar(4000),
  call_feedback varchar(4000),
  next_plan varchar(4000),
  version integer NOT NULL DEFAULT 1,
  created_by_id uuid NOT NULL,
  updated_by_id uuid NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ck_period_prolongations_report_url CHECK (report_url IS NULL OR report_url ~ '^https?://'),
  -- Проведённый созвон — с датой и итогами
  CONSTRAINT ck_period_prolongations_call CHECK (
    NOT call_held OR (call_at IS NOT NULL AND length(btrim(coalesce(call_summary, ''))) > 0)
  ),
  CONSTRAINT fk_period_prolongations_period FOREIGN KEY (period_id) REFERENCES project_periods(id) ON DELETE RESTRICT,
  CONSTRAINT fk_period_prolongations_call_event FOREIGN KEY (call_event_id) REFERENCES events(id) ON DELETE RESTRICT,
  CONSTRAINT fk_period_prolongations_created_by FOREIGN KEY (created_by_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_period_prolongations_updated_by FOREIGN KEY (updated_by_id) REFERENCES users(id) ON DELETE RESTRICT
);
-- Новая пустая таблица в этой миграции: конкурентных записей ещё нет.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_period_prolongations_call_event ON period_prolongations(call_event_id);
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_period_prolongations_created_by ON period_prolongations(created_by_id);
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_period_prolongations_updated_by ON period_prolongations(updated_by_id);

-- Управленческая аналитика (§5–6.3): права ролей по умолчанию. Руководство (системные
-- роли) получает её в коде; РОП, исполнитель и закрытые роли — нет. Данные блоков
-- ограничены собственными правами роли: тимлид и опер. маркетолог видят свои проекты,
-- финансовые роли — договорные суммы и начисления без маржи.
INSERT INTO role_grants (role_id, resource, level, scope)
SELECT id, 'analytics', 'READ', 'ALL'::"AccessScope"
FROM roles
WHERE code IN ('TEAM_LEAD', 'OPERATIONS_MARKETER', 'FINANCIER', 'ACCOUNTANT') AND NOT is_system
ON CONFLICT (role_id, resource, scope) DO NOTHING;
