import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { ComponentDto, TermResponse } from '../../../shared/api/schema';
import { SENSITIVE } from '../../../shared/api/sensitive';
import { compare, isDecimal } from '../../../shared/lib/decimal';
import { today } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { DateInput } from '../../../shared/ui/DateInput';
import { Modal } from '../../../shared/ui/Modal';
import { Loading, ProtectedError } from '../../../shared/ui/QueryState';
import { Select } from '../../../shared/ui/Select';
import { useToast } from '../../../shared/ui/Toast';
import { ComponentRows } from './ComponentRows';
import { grades, roles } from './model';
import { adwaveTerms, termsKey, type Grade, type RoleCode } from './rates';

const options = (map: Record<string, string>) =>
  Object.entries(map).map(([value, label]) => ({ value, label }));

/** Число без лишних нулей: 30000 и 30000.00 — одно значение. */
function same(a?: string | null, b?: string | null) {
  const x = a == null || a === '' ? null : a;
  const y = b == null || b === '' ? null : b;
  if (x === null || y === null) return x === y;
  return isDecimal(x) && isDecimal(y) ? compare(x, y) === 0 : x === y;
}

/** Значение отличается от предложенного шаблоном (ТЗ 2.1 §4: ручные правки видны). */
export function differs(value: ComponentDto, template?: ComponentDto) {
  if (!template) return true;
  return (
    value.state !== template.state ||
    !same(value.amount, template.amount) ||
    !same(value.percent, template.percent) ||
    (value.serviceId ?? null) !== (template.serviceId ?? null)
  );
}

export interface TermStart {
  roleCode: RoleCode;
  grade: Grade | null;
  date: string;
}

/**
 * Согласование условий сотрудника: значения предлагает шаблон на дату, сохраняются они
 * только явно. Новая версия шаблона применяется этим же действием с новой даты.
 */
export function TermDialog({
  employeeId,
  start,
  onClose,
}: {
  employeeId: string;
  start?: TermStart;
  onClose: () => void;
}) {
  const toast = useToast();
  const cache = useQueryClient();
  const [role, setRole] = useState<RoleCode>(
    start?.roleCode ?? 'TARGETOLOGIST',
  );
  const [grade, setGrade] = useState<Grade | null>(
    start ? start.grade : 'MIDDLE',
  );
  const [date, setDate] = useState(start?.date ?? today());
  const [reason, setReason] = useState('');
  /** Правки пользователя поверх предложения; сбрасываются при смене роли или даты */
  const [edited, setEdited] = useState<{ key: string; rows: ComponentDto[] }>();
  const query = {
    roleCode: role,
    date,
    ...(role === 'TARGETOLOGIST' && grade ? { grade } : {}),
  };
  const key = JSON.stringify(query);
  const proposal = useQuery({
    queryKey: [...termsKey(employeeId), 'proposal', key],
    queryFn: ({ signal }) => adwaveTerms.proposal(employeeId, query, signal),
    enabled: /^\d{4}-\d{2}-\d{2}$/.test(date),
    ...SENSITIVE,
  });
  const template = proposal.data?.values ?? [];
  const rows = edited?.key === key ? edited.rows : template;
  const save = useMutation({
    mutationFn: () =>
      adwaveTerms.save(employeeId, {
        roleCode: role,
        grade: role === 'TARGETOLOGIST' ? grade : null,
        validFrom: date,
        schemeId: proposal.data?.scheme?.id ?? null,
        reason: reason.trim(),
        values: rows,
      }),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: termsKey(employeeId) });
      toast.success('Условия сохранены');
      onClose();
    },
  });
  const byCode = new Map(template.map((v) => [v.code, v]));
  return (
    <Modal
      title="Условия оплаты AdWave"
      onClose={() => {
        if (!save.isPending) onClose();
      }}
    >
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!save.isPending) save.mutate();
        }}
      >
        <div className="field-row">
          <div className="field">
            <span className="field-label">Роль</span>
            <Select
              aria-label="Роль"
              value={role}
              options={options(roles)}
              onChange={(v) => {
                setRole(v as RoleCode);
                setGrade(v === 'TARGETOLOGIST' ? 'MIDDLE' : null);
              }}
            />
          </div>
          {role === 'TARGETOLOGIST' && (
            <div className="field">
              <span className="field-label">Грейд</span>
              <Select
                aria-label="Грейд"
                value={grade ?? ''}
                options={options(grades)}
                onChange={(v) => {
                  setGrade(v as Grade);
                }}
              />
            </div>
          )}
        </div>
        <div className="field">
          <span className="field-label">Действуют с</span>
          <DateInput label="Действуют с" value={date} onValueChange={setDate} />
        </div>
        {proposal.isPending ? (
          <Loading />
        ) : (
          <>
            <p className="hint">
              {proposal.data?.scheme
                ? `Значения из шаблона «${proposal.data.scheme.name}», версия ${String(proposal.data.scheme.version)}. Правки отмечаются.`
                : role === 'COPYWRITER'
                  ? 'Процент согласуется индивидуально: шаблон его не подставляет.'
                  : 'Опубликованного шаблона на дату нет: заполните значения или оставьте «Требует уточнения».'}
            </p>
            <ComponentRows
              rows={rows}
              change={(next) => {
                setEdited({ key, rows: next });
              }}
              overridden={
                proposal.data?.scheme
                  ? (code) => {
                      const value = rows.find((r) => r.code === code);
                      return !!value && differs(value, byCode.get(code));
                    }
                  : undefined
              }
            />
          </>
        )}
        <label className="field">
          Основание
          <input
            required
            maxLength={500}
            aria-label="Основание"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
            }}
          />
        </label>
        <ProtectedError error={proposal.error ?? save.error} />
        <div className="button-row">
          <Button
            type="submit"
            loading={save.isPending}
            disabled={!proposal.data}
          >
            Сохранить условия
          </Button>
          <Button
            variant="secondary"
            disabled={save.isPending}
            onClick={onClose}
          >
            Отмена
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Значение для таблицы: «Требует уточнения» — не ноль. */
export function valueText(v: TermResponse['values'][number]) {
  if (v.state === 'NOT_APPLICABLE') return 'Не применяется';
  if (v.state === 'NEEDS_CLARIFICATION') return 'Требует уточнения';
  return v.percent != null ? `${v.percent} %` : `${v.amount ?? ''} ₸`;
}
