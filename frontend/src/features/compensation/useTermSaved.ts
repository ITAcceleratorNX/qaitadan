import { useQueryClient } from '@tanstack/react-query';
import type { SavedPaymentTermResponse } from '../../shared/api/schema';
import { useToast } from '../../shared/ui/Toast';
import { PROJECTS_KEY } from '../projects/api';
import { paymentTermsApi } from './api';

/** Что стало со ставкой в проектах: назначения без ставки получают её сразу (ADR-27 D5). */
export function projectRatesText({ filled, missing }: ProjectRates) {
  return [
    filled > 0 && `Ставка подставлена в проекты: ${String(filled)}.`,
    missing > 0 &&
      `Без ставки осталось участий: ${String(missing)}. Выберите её в проекте: «Команда» → «Ставка».`,
  ]
    .filter((part) => part !== false)
    .join(' ');
}

type ProjectRates = SavedPaymentTermResponse['projectRates'];

/** После сохранения условий: обновить условия и состав проектов, сообщить итог. */
export function useTermSaved(employeeId: string) {
  const toast = useToast();
  const client = useQueryClient();
  return async (saved: SavedPaymentTermResponse, done: string) => {
    await Promise.all([
      client.invalidateQueries({ queryKey: paymentTermsApi.key(employeeId) }),
      client.invalidateQueries({ queryKey: PROJECTS_KEY }),
    ]);
    const rates = projectRatesText(saved.projectRates);
    toast.success(rates ? `${done}. ${rates}` : done);
  };
}
