import { useQuery } from '@tanstack/react-query';
import type { ServiceResponse } from '../../shared/api/schema';
import { formatMoney, formatQuantity } from '../../shared/lib/format';
import { CardRow } from '../../shared/ui/EntityCard';
import { OrNotSet } from '../../shared/ui/Versions';
import { useAuth } from '../auth/AuthContext';
import { specializationsQuery } from '../employees/api';
import { useReferences } from '../references/ReferencesContext';
import { servicesApi } from './api';
import { CatalogBoard } from './CatalogBoard';
import { ServiceModal } from './ServiceModal';

/** Названия требуемых специализаций; без права на их список — только число. */
function SpecializationNames({ ids }: { ids: readonly string[] }) {
  const { can } = useAuth();
  const { data } = useQuery({
    ...specializationsQuery,
    enabled: can('employees.read'),
  });
  if (ids.length === 0) return <OrNotSet value={null} />;
  if (!data) return <>{ids.length}</>;
  return (
    <>
      {ids
        .map(
          (id) =>
            data.find((item) => item.id === id)?.name ?? 'Недоступная запись',
        )
        .join(', ')}
    </>
  );
}

export default function ServicesTab() {
  const { label } = useReferences();

  return (
    <CatalogBoard<ServiceResponse>
      queryKey={servicesApi.key}
      searchPlaceholder="Поиск по услугам"
      addLabel="Добавить услугу"
      accusative="услугу"
      list={servicesApi.list}
      setActive={servicesApi.setActive}
      prices={servicesApi.prices}
      renderDetails={(service) => (
        <>
          <CardRow label="Тип">{label('serviceType', service.type)}</CardRow>
          <CardRow label="Клиентская цена">
            <OrNotSet value={service.unitPrice} format={formatMoney} /> /{' '}
            {service.billingUnit}
          </CardRow>
          {service.workUnit && service.baseVolume && (
            <CardRow label={service.workUnit.name}>
              {formatQuantity(service.baseVolume)}
            </CardRow>
          )}
          <CardRow label="Специализации">
            <SpecializationNames ids={service.specializationIds} />
          </CardRow>
          {service.workScope && <div>{service.workScope}</div>}
        </>
      )}
      renderForm={(props) => <ServiceModal {...props} />}
    />
  );
}
