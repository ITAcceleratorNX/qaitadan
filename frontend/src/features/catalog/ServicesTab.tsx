import type { ServiceResponse } from '../../shared/api/schema';
import { formatMoney, formatQuantity } from '../../shared/lib/format';
import { useReferences } from '../references/ReferencesContext';
import { servicesApi } from './api';
import { CardRow } from '../../shared/ui/EntityCard';
import { CatalogBoard } from './CatalogBoard';
import { ServiceModal } from './ServiceModal';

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
      renderDetails={(service) => (
        <>
          <CardRow label="Тип">{label('serviceType', service.type)}</CardRow>
          <CardRow label="Стоимость">
            {service.unitPrice === null
              ? 'Не задана'
              : formatMoney(service.unitPrice)}{' '}
            / {service.billingUnit}
          </CardRow>
          {service.workUnit && service.baseVolume && (
            <CardRow label={service.workUnit.name}>
              {formatQuantity(service.baseVolume)}
            </CardRow>
          )}
          {service.workScope && <div>{service.workScope}</div>}
        </>
      )}
      renderForm={(props) => <ServiceModal {...props} />}
    />
  );
}
