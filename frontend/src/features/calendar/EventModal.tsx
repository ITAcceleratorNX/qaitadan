import { useQuery } from '@tanstack/react-query';
import { Modal } from '../../shared/ui/Modal';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { eventKey, eventsApi, type CalendarEvent } from './api';
import { EventDetails } from './EventDetails';

/** Событие из календаря; после действий перечитывается. */
export function EventModal({
  event,
  onClose,
}: {
  event: CalendarEvent;
  onClose: () => void;
}) {
  const current = useQuery({
    queryKey: eventKey(event.id),
    queryFn: ({ signal }) => eventsApi.get(event.id, signal),
    initialData: event,
  });
  return (
    <Modal title={current.data.title} onClose={onClose}>
      <ErrorBanner error={current.error} />
      <EventDetails event={current.data} showProject />
    </Modal>
  );
}
