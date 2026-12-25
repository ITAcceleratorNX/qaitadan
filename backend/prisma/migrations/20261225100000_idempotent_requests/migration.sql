SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Повтор запроса с тем же ключом возвращает прежний результат (ADR-35 п. 7).
-- Хранятся отпечаток тела и ссылки на результат: сумм и личных данных здесь нет.
CREATE TABLE "idempotent_requests" (
    "actor_id" UUID NOT NULL,
    "operation" VARCHAR(100) NOT NULL,
    "idempotency_key" VARCHAR(100) NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "result" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "idempotent_requests_pkey" PRIMARY KEY ("actor_id", "operation", "idempotency_key"),
    CONSTRAINT "ck_idempotent_requests_key" CHECK (btrim("idempotency_key") <> '' AND btrim("operation") <> ''),
    CONSTRAINT "fk_idempotent_requests_actor" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

RESET statement_timeout;
RESET lock_timeout;
