SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- ТЗ «Клиенты и продажи»: журнал потребностей и коммуникаций сделки.
-- Записи только добавляются (grants.sql); этап — на момент записи.
CREATE TYPE "DealNoteKind" AS ENUM ('NEED', 'COMMUNICATION', 'EXTERNAL_DATA', 'COMMENT');

CREATE TABLE "deal_notes" (
    "id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "kind" "DealNoteKind" NOT NULL,
    "stage" "DealStage" NOT NULL,
    "text" VARCHAR(4000) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deal_notes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_deal_notes_text" CHECK (btrim("text") <> ''),
    -- Внешние данные появляются только на 1.4–1.7 (расчёт, ИКП, второй созвон, финальное КП).
    CONSTRAINT "ck_deal_notes_external_stage" CHECK (
        "kind" <> 'EXTERNAL_DATA'
        OR "stage" IN ('PROJECT_CALCULATION', 'INDIVIDUAL_PROPOSAL', 'SECOND_CALL', 'FINAL_PROPOSAL')
    ),
    CONSTRAINT "fk_deal_notes_deal_id" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_deal_notes_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- Индекс новой пустой таблицы.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_deal_notes_deal_id" ON "deal_notes"("deal_id", "created_at");
-- Индекс новой пустой таблицы.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_deal_notes_created_by_id" ON "deal_notes"("created_by_id");
