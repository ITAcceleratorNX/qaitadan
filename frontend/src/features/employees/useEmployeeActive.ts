import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { EmployeeResponse } from '../../shared/api/schema';
import { useConfirm } from '../../shared/ui/ConfirmDialog';
import { useToast } from '../../shared/ui/Toast';
import { EMPLOYEES_KEY, employeesApi } from './api';

/**
 * Архив и восстановление профиля (ТЗ №3 §5.3). Архив отзывает доступ связанной
 * учётной записи; при активных назначениях backend откажет и назовёт причину.
 * Восстановление не возвращает роли, доступ и назначения.
 */
export function useEmployeeActive() {
  const confirm = useConfirm();
  const toast = useToast();
  const queryClient = useQueryClient();
  const move = useMutation({
    mutationFn: (employee: EmployeeResponse) =>
      employeesApi.setActive(employee.id, !employee.isActive),
    onSuccess: (_, employee) => {
      toast.success(
        employee.isActive
          ? `Перенесено в архив: «${employee.fullName}»`
          : `Восстановлено из архива: «${employee.fullName}»`,
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: EMPLOYEES_KEY }),
  });

  async function changeActive(employee: EmployeeResponse) {
    const confirmed = await confirm(
      employee.isActive
        ? {
            title: 'Отправить сотрудника в архив?',
            message: [
              `«${employee.fullName}» нельзя будет выбрать в новых записях; история сохранится.`,
              employee.account &&
                'Доступ связанной учётной записи к CRM будет отозван, её сеансы завершатся.',
              'Если у сотрудника есть активные назначения на проекты, архив не выполнится: сначала их нужно завершить.',
            ]
              .filter(Boolean)
              .join(' '),
            confirmLabel: 'В архив',
          }
        : {
            title: 'Восстановить сотрудника?',
            message:
              'Роли, доступ к CRM и назначения на проекты не вернутся автоматически: их выдают заново.',
            confirmLabel: 'Восстановить',
          },
    );
    if (confirmed) move.mutate(employee);
  }

  return { changeActive, error: move.error, isPending: move.isPending };
}
