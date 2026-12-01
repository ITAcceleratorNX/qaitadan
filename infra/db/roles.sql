-- Роли PostgreSQL (§12.4 плана, SEC-10). Выполняет администратор базы, когда подключён
-- к базе CRM; скрипт можно запускать повторно:
--   psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -f infra/db/roles.sql
--
--   app_migrator  владеет схемой, нужна только шагу миграции;
--   app_runtime   приложение и его команды: читает и меняет данные, но не структуру;
--   app_backup    ежедневный бэкап: только чтение;
--   app_readonly  аналитика и поддержка. Видит зарплаты и личные данные в обход прав CRM,
--                 поэтому войти под ней нельзя, пока это не согласуют CEO или опер. директор.
--
-- Паролей здесь нет. Задайте их командой psql \password: она отправляет серверу только
-- хеш, и пароль не попадает в его журнал. Без пароля подключиться по сети нельзя.
-- Права на таблицы — grants.sql, их выдаёт app_migrator после каждой миграции.

DO $$
DECLARE
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['app_migrator', 'app_runtime', 'app_backup', 'app_readonly']
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('CREATE ROLE %I', role_name);
    END IF;
    -- Только право входа: роль не может создавать базы и другие роли
    EXECUTE format(
      'ALTER ROLE %I NOCREATEDB NOCREATEROLE %s',
      role_name,
      CASE role_name WHEN 'app_readonly' THEN 'NOLOGIN' ELSE 'LOGIN' END
    );
  END LOOP;
END $$;

-- Зависший запрос не держит соединение и блокировки
ALTER ROLE app_runtime SET statement_timeout = '30s';
ALTER ROLE app_runtime SET lock_timeout = '10s';
ALTER ROLE app_runtime SET idle_in_transaction_session_timeout = '60s';

ALTER ROLE app_backup SET default_transaction_read_only = on;
ALTER ROLE app_readonly SET default_transaction_read_only = on;
ALTER ROLE app_readonly SET statement_timeout = '60s';

-- Владелец базы владеет и схемой public (через pg_database_owner, PostgreSQL 15+), поэтому
-- app_migrator может создавать таблицы и расширения. Подключаться могут только роли CRM
-- и администратор, чтобы повторить скрипт: по умолчанию это может любая роль сервера.
DO $$
DECLARE
  db text := current_database();
  -- В управляемой базе администратор не суперпользователь. Чтобы передать базу и менять
  -- права на неё, он на время получает роль нового владельца
  needs_membership boolean := NOT pg_has_role(current_user, 'app_migrator', 'USAGE');
BEGIN
  IF needs_membership THEN
    EXECUTE format('GRANT app_migrator TO %I WITH INHERIT TRUE, SET TRUE', current_user);
  END IF;

  EXECUTE format('ALTER DATABASE %I OWNER TO app_migrator', db);
  EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', db);
  EXECUTE format(
    'GRANT CONNECT ON DATABASE %I TO app_runtime, app_backup, app_readonly, %I',
    db, current_user
  );

  IF needs_membership THEN
    EXECUTE format('REVOKE app_migrator FROM %I', current_user);
  END IF;
END $$;
