import { servicesApi, type Service } from '../../api/catalog';
import { formatMoney } from '../../format';
import { useReferences } from '../../references/ReferencesContext';
import { CardRow, CatalogBoard } from './CatalogBoard';
import { ServiceModal } from './ServiceModal';

export function ServicesTab() {
  const { label } = useReferences();

  return (
    <CatalogBoard<Service>
      searchPlaceholder="Поиск по услугам"
      addLabel="+ Услуга"
      accusative="услугу"
      list={servicesApi.list}
      setActive={servicesApi.setActive}
      renderDetails={(service) => (
        <>
          <CardRow label="Тип">{label('serviceType', service.type)}</CardRow>
          <CardRow label="Стоимость">
            {formatMoney(service.unitPrice)} / {service.billingUnit}
          </CardRow>
          {service.workUnit && service.baseVolume && (
            <CardRow label={service.workUnit.name}>
              {Number(service.baseVolume)}
            </CardRow>
          )}
          {service.workScope && <div>{service.workScope}</div>}
        </>
      )}
      renderForm={(props) => <ServiceModal {...props} />}
    />
  );
}
