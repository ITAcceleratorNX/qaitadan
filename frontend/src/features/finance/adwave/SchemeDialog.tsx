import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { SchemeDto, SchemeResponse } from '../../../shared/api/schema';
import { Button } from '../../../shared/ui/Button';
import { Modal } from '../../../shared/ui/Modal';
import { DateInput } from '../../../shared/ui/DateInput';
import { ProtectedError } from '../../../shared/ui/QueryState';
import { Select } from '../../../shared/ui/Select';
import { SchemeFields } from './SchemeFields';
import {
  blank,
  copyFields,
  labels,
  roles,
  schemeKey,
  schemes,
  states,
} from './model';

export type Dialog = {
  mode: 'create' | 'edit' | 'revision' | 'view' | 'publish' | 'archive';
  row?: SchemeResponse;
};
const options = (map: Record<string, string>) =>
  Object.entries(map).map(([value, label]) => ({ value, label }));
const grades = { JUNIOR: 'Junior', MIDDLE: 'Middle', SENIOR: 'Senior' };

export function SchemeDialog({
  dialog,
  close,
}: {
  dialog: Dialog;
  close: () => void;
}) {
  const { mode, row } = dialog;
  const [value, setValue] = useState(() =>
    row ? copyFields(row, mode === 'revision') : blank('TARGETOLOGIST'),
  );
  const [reason, setReason] = useState('');
  const cache = useQueryClient();
  const change = (patch: Partial<SchemeDto>) => {
    setValue((v) => ({ ...v, ...patch }));
  };
  const action = mode === 'publish' || mode === 'archive';
  const readOnly = mode === 'view' || action;
  const save = useMutation({
    mutationFn: () =>
      row && action
        ? schemes.action(row, reason, mode === 'publish')
        : schemes.save(value, mode === 'edit' ? row : undefined),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: schemeKey });
      close();
    },
  });
  return (
    <Modal
      title={
        {
          create: 'Новая схема оплаты',
          revision: 'Новая версия схемы',
          edit: 'Черновик схемы',
          publish: 'Публикация схемы',
          archive: 'Архивирование схемы',
          view: 'Схема оплаты',
        }[mode]
      }
      onClose={() => {
        if (!save.isPending) close();
      }}
    >
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!save.isPending && mode !== 'view') save.mutate();
        }}
      >
        {readOnly ? (
          <>
            <h3>{value.name}</h3>
            <p>
              {roles[value.roleCode]} {value.grade} · с {value.validFrom}
            </p>
            <dl className="detail-grid">
              {value.components.map((c) => (
                <div key={c.code}>
                  <dt>{labels[c.code]}</dt>
                  <dd>
                    {c.state === 'SET'
                      ? c.percent != null
                        ? c.percent + ' %'
                        : (c.amount ?? '') + ' ₸'
                      : states[c.state]}
                  </dd>
                </div>
              ))}
              {value.tiers.map((t, i) => (
                <div key={i}>
                  <dt>
                    {t.lower}–{t.upper ?? '∞'}
                  </dt>
                  <dd>
                    {t.percent != null
                      ? t.percent + ' %'
                      : t.amount != null
                        ? t.amount + ' ₸'
                        : 'Требует уточнения'}
                  </dd>
                </div>
              ))}
            </dl>
            {action && (
              <>
                <p className="hint">
                  Ранее согласованные условия сотрудников сохранятся.
                </p>
                <label className="field">
                  Основание
                  <input
                    required
                    maxLength={500}
                    value={reason}
                    onChange={(e) => {
                      setReason(e.target.value);
                    }}
                  />
                </label>
              </>
            )}
          </>
        ) : (
          <>
            <label className="field">
              Название
              <input
                required
                maxLength={200}
                value={value.name}
                onChange={(e) => {
                  change({ name: e.target.value });
                }}
              />
            </label>
            <div className="field-row">
              <div className="field">
                <span className="field-label">Роль</span>
                <Select
                  aria-label="Роль схемы"
                  disabled={!!value.sourceId}
                  value={value.roleCode}
                  options={options(roles)}
                  onChange={(v) => {
                    const initial = blank(v as SchemeDto['roleCode']);
                    change({
                      roleCode: initial.roleCode,
                      grade: initial.grade,
                      components: initial.components,
                      tiers: [],
                    });
                  }}
                />
              </div>
              {value.roleCode === 'TARGETOLOGIST' && (
                <div className="field">
                  <span className="field-label">Грейд</span>
                  <Select
                    aria-label="Грейд схемы"
                    disabled={!!value.sourceId}
                    value={value.grade ?? ''}
                    options={options(grades)}
                    onChange={(grade) => {
                      change({ grade: grade as SchemeDto['grade'] });
                    }}
                  />
                </div>
              )}
            </div>
            <div className="field">
              <span className="field-label">Действует с</span>
              <DateInput
                label="Действует с"
                value={value.validFrom}
                onValueChange={(validFrom) => {
                  change({ validFrom });
                }}
              />
            </div>
            <SchemeFields value={value} change={change} />
            <label className="field">
              Основание
              <input
                required
                maxLength={500}
                value={value.reason}
                onChange={(e) => {
                  change({ reason: e.target.value });
                }}
              />
            </label>
          </>
        )}
        <ProtectedError error={save.error} />
        <div className="button-row">
          {mode !== 'view' && (
            <Button type="submit" loading={save.isPending}>
              {mode === 'publish'
                ? 'Опубликовать'
                : mode === 'archive'
                  ? 'Архивировать'
                  : 'Сохранить черновик'}
            </Button>
          )}
          <Button variant="secondary" disabled={save.isPending} onClick={close}>
            Закрыть
          </Button>
        </div>
      </form>
    </Modal>
  );
}
