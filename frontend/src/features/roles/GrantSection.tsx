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
            <StatusBadge tone="warning">Руководство</StatusBadge>
          )}
        </span>
        {needs.length > 0 && (
          <small className="grant-needs">Нужно также: {needs.join(', ')}</small>
        )}
      </div>
      <div className="grant-row-controls">
        <div className="grant-control">
          <span aria-hidden="true">Доступ:</span>
          <Select
            aria-label={`Доступ: ${name}`}
            value={grant.level}
            disabled={readOnly || resource.levels.length < 2}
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
          <Select
            aria-label={`Записи: ${name}`}
            value={grant.scope}
            disabled={readOnly || scopes.length < 2}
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
