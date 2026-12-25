import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';

const SPECIALIZATION = 'specialization';
const DIRECTION = 'direction';

/** Ссылка на условия сотрудника, подходящие проекту: из команды и загрузки. */
export const paymentTermsLink = (employeeId: string, directionId?: string) =>
  `/team/employees/${employeeId}?tab=payment${
    directionId ? `&${DIRECTION}=${directionId}` : ''
  }`;

/** Отбор условий: специализация и направление живут в адресе, чтобы на них вела ссылка. */
export function useTermFilter() {
  const [params, setParams] = useSearchParams();
  /** Пусто — все версии, иначе только действующие в этот день */
  const [date, setDate] = useState('');
  const set = (name: string) => (value: string) => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true },
    );
  };
  return {
    date,
    setDate,
    specializationId: params.get(SPECIALIZATION) ?? '',
    setSpecializationId: set(SPECIALIZATION),
    directionId: params.get(DIRECTION) ?? '',
    setDirectionId: set(DIRECTION),
  };
}
export type TermFilter = ReturnType<typeof useTermFilter>;
