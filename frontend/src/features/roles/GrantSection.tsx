import { useState } from 'react';
import { Button, IconButton } from '../../shared/ui/Button';
import { StatusBadge } from '../../shared/ui/Feedback';
import { Select } from '../../shared/ui/Select';
import {
  findLevel,
  findResource,
  freeScopes,
  grantKey,
  isSensitive,
  withLevel,
  type Catalog,
  type Grant,
  type Requirement,
} from './grants';
import { AddGrants } from './AddGrants';

type GrantSectionProps = {
  catalog: Catalog;
  section: { code: string; name: string };
  grants: Grant[];
  missing: Requirement[];
  readOnly: boolean;
  onChange: (grants: Grant[]) => void;
};

/** Раздел каталога: права роли в нём, у каждого — «Доступ» и «Записи». */
export function GrantSection({
  catalog,
  section,
  grants,
  missing,
  readOnly,
  onChange,
}: GrantSectionProps) {
  const [adding, setAdding] = useState(false);
  const resources = catalog.resources.filter(
    (resource) => resource.section === section.code,
  );
  const order = (grant: Grant) =>
    resources.findIndex(({ code }) => code === grant.resource);
  const rows = grants
    .filter((grant) => order(grant) >= 0)
    .sort((a, b) => order(a) - order(b));

  const replace = (from: Grant, to: Grant | null) => {
    onChange(
      grants.flatMap((grant) =>
        grantKey(grant) !== grantKey(from) ? [grant] : to ? [to] : [],
      ),
    );
  };

  return (
    <div className="grant-section">
      <div className="grant-section-head">
        <h4>
          {section.name} <span className="count-pill">{rows.length}</span>
        </h4>
        {!readOnly && (
          <Button
            size="sm"
            variant="secondary"
            icon="plus"
            aria-expanded={adding}
            // В каждом разделе своя кнопка: в названии для экранного диктора — раздел
            aria-label={`Добавить права: ${section.name}`}
            onClick={() => {
              setAdding((open) => !open);
            }}
          >
            Добавить права
          </Button>
        )}
      </div>
      {adding && (
        <AddGrants
          title={`Права раздела «${section.name}»`}
          resources={resources}
          grants={grants}
          onChange={onChange}
          onClose={() => {
            setAdding(false);
          }}
        />
      )}
      {rows.map((grant) => (
        <GrantRow
          key={grantKey(grant)}
          catalog={catalog}
          grant={grant}
          grants={grants}
          missing={missing.filter(
            (item) => grantKey(item.grant) === grantKey(grant),
          )}
          readOnly={readOnly}
          onChange={(next) => {
            replace(grant, next);
          }}
        />
      ))}
      {rows.length === 0 && (
        <p className="grant-empty">В этом разделе прав нет.</p>
      )}
    </div>
  );
}

type GrantRowProps = {
  catalog: Catalog;
  grant: Grant;
  grants: Grant[];
  missing: Requirement[];
  readOnly: boolean;
  onChange: (grant: Grant | null) => void;
};

function GrantRow({
  catalog,
  grant,
  grants,
  missing,
  readOnly,
  onChange,
}: GrantRowProps) {
  const resource = findResource(catalog, grant.resource);
  if (!resource) return null;
  const name = resource.name;
  const scopeName = (code: string) =>
    catalog.scopes.find((scope) => scope.code === code)?.name ?? code;
  const scopes = freeScopes(catalog, grants, grant);
  const needs = missing.map(({ resource: code, level }) => {
    const required = findResource(catalog, code);
    const levelName = findLevel(catalog, { resource: code, level })?.name;
    return `«${required?.name ?? code}» — ${(levelName ?? level).toLowerCase()}`;
  });

  return (
    <div className="grant-row">
      <div className="grant-row-name">
        <span>
          {name}
          {isSensitive(catalog, grant) && (
            <span title={MANAGEMENT_HINT}>
              <StatusBadge tone="warning">Руководство</StatusBadge>
            </span>
          )}
        </span>
        {needs.length > 0 && (
          <small className="grant-needs">Нужно также: {needs.join(', ')}</small>
        )}
      </div>
      <div className="grant-row-controls">
        <div className="grant-control">
          <span aria-hidden="true">Доступ:</span>
          <Choice
            label={`Доступ: ${name}`}
            value={grant.level}
            readOnly={readOnly}
            options={resource.levels.map(({ code, name: label }) => ({
              value: code,
              label,
            }))}
            onChange={(level) => {
              onChange(withLevel(catalog, grant, level));
            }}
          />
        </div>
        <div className="grant-control">
          <span aria-hidden="true">Записи:</span>
          <Choice
            label={`Записи: ${name}`}
            value={grant.scope}
            readOnly={readOnly}
            options={scopes.map((code) => ({
              value: code,
              label: scopeName(code),
            }))}
            onChange={(scope) => {
              onChange({ ...grant, scope: scope as Grant['scope'] });
            }}
          />
        </div>
        {!readOnly && (
          <IconButton
            icon="close"
            variant="ghost"
            size="sm"
            label={`Убрать право «${name}»`}
            onClick={() => {
              onChange(null);
            }}
          />
        )}
      </div>
    </div>
  );
}

const MANAGEMENT_HINT =
  'Право на чужие деньги, ставки, маржу или личные данные. Учёткой с такой ролью управляет только руководство: CEO или операционный директор.';

/**
 * Выбор уровня или области. Если выбирать не из чего (один вариант) или роль только для
 * просмотра — обычный текст, а не серое поле, похожее на сломанное.
 */
function Choice({
  label,
  value,
  options,
  readOnly,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  readOnly: boolean;
  onChange: (value: string) => void;
}) {
  if (readOnly || options.length < 2)
    return (
      <span className="grant-value" aria-label={label}>
        {options.find((o) => o.value === value)?.label ?? value}
      </span>
    );
  return (
    <Select
      aria-label={label}
      value={value}
      options={options}
      onChange={onChange}
    />
  );
}
