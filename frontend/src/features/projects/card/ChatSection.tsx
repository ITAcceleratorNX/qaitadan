import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { api, unwrap } from '../../../shared/api/client';
import { isAccessDenied } from '../../../shared/api/errors';
import type { ChannelResponse } from '../../../shared/api/schema';
import { Button } from '../../../shared/ui/Button';
import { Modal } from '../../../shared/ui/Modal';
import { ErrorBanner } from '../../../shared/ui/QueryState';
import {
  Form,
  FormActions,
  SelectField,
  TextField,
} from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { useReferences } from '../../references/ReferencesContext';
import { projectKey } from '../api';
import { Section } from './Section';

const PROVIDERS = ['TELEGRAM', 'WHATSAPP', 'OTHER'] as const;

const chatSchema = z.object({
  provider: z.enum(PROVIDERS),
  url: z
    .string()
    .trim()
    .regex(/^https:\/\/\S+$/, 'Ссылка вида https://…')
    .max(1000),
});
type ChatForm = z.infer<typeof chatSchema>;

const chatsKey = (projectId: string) =>
  [...projectKey(projectId), 'chats'] as const;

/**
 * Чат проекта (ADR-27 D10): только сохранённая ссылка. Формат чата не утверждён, поэтому
 * чат не создаётся и не имитируется; без ссылки — «Чат не подключён».
 */
export function ChatSection({
  projectId,
  canWrite,
}: {
  projectId: string;
  canWrite: boolean;
}) {
  const { label } = useReferences();
  const [editing, setEditing] = useState<ChannelResponse | 'new'>();
  const chats = useQuery({
    queryKey: chatsKey(projectId),
    queryFn: ({ signal }) =>
      unwrap(
        api.GET('/api/v1/projects/{id}/communication-channels', {
          params: { path: { id: projectId } },
          signal,
        }),
      ),
  });
  const links = (chats.data?.items ?? []).filter((chat) => chat.url);
  // Чат — часть полной карточки: кто видит проект только для взятия или по ссылке,
  // получает 403/404. Блок тогда не показываем, а не пишем «Запись не найдена».
  if (isAccessDenied(chats.error)) return null;
  return (
    <Section
      id="project-chat"
      title="Чат проекта"
      action={
        canWrite && (
          <Button
            size="sm"
            variant="secondary"
            icon="plus"
            onClick={() => {
              setEditing('new');
            }}
          >
            Добавить ссылку
          </Button>
        )
      }
    >
      <ErrorBanner error={chats.error} />
      {!chats.isPending && links.length === 0 && (
        <p className="hint">Чат не подключён.</p>
      )}
      <ul className="plain-list">
        {links.map((chat) => (
          <li key={chat.id}>
            <span>
              {label('channelProvider', chat.provider)}:{' '}
              <a href={chat.url ?? ''} target="_blank" rel="noreferrer">
                {chat.url}
              </a>
            </span>
            {canWrite && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEditing(chat);
                }}
              >
                Изменить
              </Button>
            )}
          </li>
        ))}
      </ul>
      {editing && (
        <ChatModal
          projectId={projectId}
          chat={editing === 'new' ? undefined : editing}
          existing={chats.data?.items ?? []}
          onClose={() => {
            setEditing(undefined);
          }}
        />
      )}
    </Section>
  );
}

function ChatModal({
  projectId,
  chat,
  existing,
  onClose,
}: {
  projectId: string;
  chat?: ChannelResponse;
  existing: readonly ChannelResponse[];
  onClose: () => void;
}) {
  const toast = useToast();
  const client = useQueryClient();
  const { label } = useReferences();
  const form = useForm<ChatForm>({
    resolver: zodResolver(chatSchema),
    defaultValues: {
      provider: chat?.provider ?? 'TELEGRAM',
      url: chat?.url ?? '',
    },
  });
  const save = useMutation({
    mutationFn: ({ provider, url }: ChatForm) => {
      // Ссылка одна на мессенджер: сохраняем поверх, с версией той, что уже есть
      const current = existing.find((row) => row.provider === provider);
      return unwrap(
        api.PUT('/api/v1/projects/{id}/communication-channels/{provider}', {
          params: { path: { id: projectId, provider } },
          body: { version: current?.version ?? 0, url },
        }),
      );
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: chatsKey(projectId) });
      toast.success('Ссылка на чат сохранена');
      onClose();
    },
    onError: () => client.invalidateQueries({ queryKey: chatsKey(projectId) }),
  });
  return (
    <Modal title="Ссылка на чат проекта" onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        <SelectField
          control={form.control}
          name="provider"
          label="Мессенджер"
          required
          options={PROVIDERS.map((value) => ({
            value,
            label: label('channelProvider', value),
          }))}
        />
        <TextField
          control={form.control}
          name="url"
          label="Ссылка"
          required
          maxLength={1000}
          placeholder="https://t.me/…"
        />
        <FormActions onCancel={onClose} submitLabel="Сохранить" />
      </Form>
    </Modal>
  );
}
