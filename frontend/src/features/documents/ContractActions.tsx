import { ContractSubmitButton } from './ContractSubmitButton';
import { Button } from '../../shared/ui/Button';
import type { ContractCapabilities } from './contractCapabilities';
export type ContractAction = 'terms' | 'review' | 'reject' | 'sign' | 'number';
export function ContractActions({
  dealId,
  versionId,
  capabilities,
  busy,
  onAction,
  onSend,
  onRevise,
  onAgree,
}: {
  dealId?: string | null;
  versionId: string;
  capabilities: ContractCapabilities;
  busy: boolean;
  onAction: (action: ContractAction) => void;
  onSend: () => void;
  onRevise: () => void;
  onAgree: () => void;
}) {
  return (
    <div className="modal-actions">
      {capabilities.number && (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => {
            onAction('number');
          }}
        >
          Исправить номер
        </Button>
      )}
      {capabilities.submit && (
        <>
          {capabilities.terms && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                onAction('terms');
              }}
            >
              Условия и шаблон
            </Button>
          )}
          <ContractSubmitButton
            dealId={dealId}
            versionId={versionId}
            disabled={busy || !capabilities.datesReady}
            onSend={onSend}
          />
        </>
      )}
      {capabilities.submit && !capabilities.datesReady && (
        <p className="hint">
          Перед согласованием укажите начало и окончание проекта в условиях
          договора.
        </p>
      )}
      {capabilities.review && (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => {
            onAction('review');
          }}
        >
          Комментарий / юридическая проверка
        </Button>
      )}
      {capabilities.revise && (
        <Button
          disabled={busy}
          onClick={() => {
            onRevise();
          }}
        >
          Новая редакция
        </Button>
      )}
      {capabilities.decide && (
        <>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              onAction('reject');
            }}
          >
            На доработку
          </Button>
          <Button
            disabled={busy}
            onClick={() => {
              onAgree();
            }}
          >
            Согласовать
          </Button>
        </>
      )}
      {capabilities.sign && (
        <Button
          disabled={busy}
          onClick={() => {
            onAction('sign');
          }}
        >
          Подтвердить подписание
        </Button>
      )}
    </div>
  );
}
