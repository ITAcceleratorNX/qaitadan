import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { today } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { Loading, ProtectedError } from '../../../shared/ui/QueryState';
import { Select } from '../../../shared/ui/Select';
import { formatMonth, monthOf, monthOptions } from '../../accruals/format';
import { useAuth } from '../../auth/AuthContext';
import { useReferences } from '../../references/ReferencesContext';
import type { RulesVersion } from './api';
import { PublishDialog } from './PublishDialog';
import { effectiveRulesQuery } from './queries';
import { RulesDialog } from './RulesDialog';
import { RulesHistory } from './RulesHistory';
import { RulesChanges, RulesList } from './RulesList';

/**
 * Финансовые настройки → «Правила зарплаты» (ADR-35): спорные случаи расчёта Production
 * настраиваются по направлению, без правки кода. У AdWave свои схемы, её здесь нет.
 */
export function PayrollRulesPanel() {
  const { ownDirections, directionId: chosen } = useReferences();
  const directions = ownDirections.filter((d) => !d.adwavePay);
  const [picked, setPicked] = useState<string>();
  const direction =
    directions.find((d) => d.id === (picked ?? chosen)) ?? directions[0];
  if (!direction) return null;
  return (
    <section className="card-section" aria-labelledby="payroll-rules">
      <div className="card-section-head">
        <h3 id="payroll-rules">Правила зарплаты</h3>
        {directions.length > 1 && (
          <Select
            aria-label="Направление правил зарплаты"
            value={direction.id}
            options={directions.map((d) => ({ value: d.id, label: d.name }))}
            onChange={setPicked}
          />
        )}
      </div>
      <p className="hint">
        Как считать спорные случаи в направлении «{direction.name}». Правила
        сохраняются уже сейчас, но начнут влиять на суммы, когда подключат
        расчёт ведомости Production. Текущие начисления они не меняют.
      </p>
      <DirectionRules key={direction.id} directionId={direction.id} />
    </section>
  );
}

function DirectionRules({ directionId }: { directionId: string }) {
  const { can } = useAuth();
  const [month, setMonth] = useState(() => monthOf(today()));
  const [dialog, setDialog] = useState<'edit' | 'publish'>();
  const effective = useQuery(effectiveRulesQuery(directionId, month));
  const close = () => {
    setDialog(undefined);
  };
  if (effective.error) return <ProtectedError error={effective.error} />;
  if (effective.isPending) return <Loading />;
  const { rules, version, draft, earliestMonth } = effective.data;
  const canWrite = can('finance.parameters.write');

  return (
    <>
      <div className="filter-bar">
        <Select
          aria-label="Месяц правил зарплаты"
          value={month}
          options={monthOptions(monthOf(today()))}
          onChange={setMonth}
        />
        {canWrite && !draft && (
          <Button
            size="sm"
            icon="plus"
            onClick={() => {
              setDialog('edit');
            }}
          >
            Изменить правила
          </Button>
        )}
      </div>
      <p className="muted-line">
        {version
          ? `Версия ${version.versionNo}, действует с месяца «${formatMonth(version.effectiveMonth)}»`
          : 'Начальные правила: для этого месяца версии нет'}
      </p>
      <RulesList rules={rules} />
      {draft && (
        <DraftBlock
          draft={draft}
          canWrite={canWrite}
          onEdit={() => {
            setDialog('edit');
          }}
          onPublish={() => {
            setDialog('publish');
          }}
        />
      )}
      <section className="card-section" aria-labelledby="payroll-rules-history">
        <h3 id="payroll-rules-history">История правил зарплаты</h3>
        <RulesHistory directionId={directionId} />
      </section>
      {dialog === 'edit' && (
        <RulesDialog
          directionId={directionId}
          draft={draft}
          month={month}
          earliestMonth={earliestMonth}
          onClose={close}
        />
      )}
      {dialog === 'publish' && draft && (
        <PublishDialog draft={draft} onClose={close} />
      )}
    </>
  );
}

function DraftBlock({
  draft,
  canWrite,
  onEdit,
  onPublish,
}: {
  draft: RulesVersion;
  canWrite: boolean;
  onEdit: () => void;
  onPublish: () => void;
}) {
  const { can } = useAuth();
  // Сравнение с правилами месяца черновика, а не того, что выбран на экране
  const target = useQuery(
    effectiveRulesQuery(draft.directionId, draft.effectiveMonth),
  );
  return (
    <section className="card-section" aria-labelledby="payroll-rules-draft">
      <h3 id="payroll-rules-draft">
        Черновик правил: {formatMonth(draft.effectiveMonth)} и далее
      </h3>
      {target.data && (
        <RulesChanges before={target.data.rules} after={draft.rules} />
      )}
      <p className="muted-line">
        Записал: {draft.createdByName}. Основание: {draft.reason}
      </p>
      <div className="button-row">
        {canWrite && (
          <Button variant="secondary" size="sm" onClick={onEdit}>
            Изменить черновик
          </Button>
        )}
        {can('finance.parameters.activate') && (
          <Button size="sm" onClick={onPublish}>
            Опубликовать
          </Button>
        )}
      </div>
    </section>
  );
}
