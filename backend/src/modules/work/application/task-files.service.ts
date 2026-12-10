import { Injectable } from '@nestjs/common';
import type { AccessContext } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { PrivateFiles } from '../../../platform/files/private-files';
import { WorkDirectory } from '../../directory';
import { assertOwnTask } from './task-executor';
import { TaskLocks } from './task-locks';
import { TaskRepository } from './task.repository';

export interface UploadTaskFile {
  readonly fileName: string;
  readonly base64: string;
}

const OPEN = new Set(['ASSIGNED', 'IN_PROGRESS', 'REWORK']);

/**
 * Файлы результата (ADR-28 В4): исполнитель прикладывает их к задаче до сдачи, версия
 * результата ссылается на них. Файл задачи не виден в документах сделки и проекта.
 */
@Injectable()
export class TaskFilesService {
  constructor(
    private readonly locks: TaskLocks,
    private readonly tasks: TaskRepository,
    private readonly directory: WorkDirectory,
    private readonly files: PrivateFiles,
  ) {}
  async upload(access: AccessContext, taskId: string, input: UploadTaskFile) {
    // Разбор файла медленный: до транзакции и блокировки проекта
    const file = await this.files.validateResult(input.fileName, input.base64);
    return this.locks.run(access, taskId, async (task) => {
      await assertOwnTask(this.directory, access, task);
      if (!OPEN.has(task.status)) throw new DomainError('TASK_FIELDS_LOCKED');
      const saved = await this.files.save(input.fileName, file, {
        type: 'TASK_FILE',
        taskId,
      });
      return {
        id: saved.id,
        fileName: saved.fileName,
        mimeType: saved.mimeType,
        sizeBytes: saved.sizeBytes,
      };
    });
  }
  /** Скачать может тот, кто видит задачу. */
  async download(access: AccessContext, taskId: string, fileId: string) {
    await this.tasks.get(access, taskId);
    const file = await this.files.get(fileId);
    if (file.taskId !== taskId) throw new DomainError('NOT_FOUND');
    return {
      fileName: file.fileName,
      mimeType: file.mimeType ?? 'application/octet-stream',
      base64: Buffer.from(file.content.bytes).toString('base64'),
    };
  }
}
