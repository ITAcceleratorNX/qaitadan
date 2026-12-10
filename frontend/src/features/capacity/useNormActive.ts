import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { CapacityNormResponse } from '../../shared/api/schema';
import { useConfirm } from '../../shared/ui/ConfirmDialog';
import type { RowAction } from '../../shared/ui/DataTable';
import { useToast } from '../../shared/ui/Toast';
import { normsApi } from './api';
import { subjectText } from './format';

/**
 * Действия строки норматива — история, новая версия, архив и восстановление:
 * общие для справочника и карточки сотрудника.
 */
export function useNormActive(
  canWrite: boolean,
  open: (kind: 'history' | 'version', norm: CapacityNormResponse) => void,
) {
  const confirm = useConfirm();
  const toast = useToast();
  const queryClient = useQueryClient();
  const move = useMutation({
    mutationFn: ({
      norm,
      isActive,
    }: {
      norm: CapacityNormResponse;
      isActive: boolean;
    }) => normsApi.setActive(norm.id, isActive),
    onSuccess: (_, { isActive }) => {
      toast.success(
        isActive ? 'Норматив восстановлен' : 'Норматив перенесён в архив',
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: normsApi.key }),
  });

  async function changeActive(norm: CapacityNormResponse) {
    const confirmed =
      !norm.isActive ||
      (await confirm({
        title: 'Перенести норматив в архив?',
        message: `${subjectText(norm)}: версия перестанет применяться. История сохранится.`,
        confirmLabel: 'В архив',
      }));
    if (confirmed) move.mutate({ norm, isActive: !norm.isActive });
  }

  function actionsFor(norm: CapacityNormResponse): RowAction[] {
    return [
      {
        label: 'История',
        onClick: () => {
          open('history', norm);
        },
      },
      ...(canWrite
        ? [
            ...(norm.isActive
              ? [
                  {
                    label: 'Новая версия',
                    onClick: () => {
                      open('version', norm);
                    },
                  },
                ]
              : []),
            {
              label: norm.isActive ? 'В архив' : 'Восстановить',
              onClick: () => void changeActive(norm),
            },
          ]
        : []),
    ];
  }

  return { actionsFor, error: move.error };
}
