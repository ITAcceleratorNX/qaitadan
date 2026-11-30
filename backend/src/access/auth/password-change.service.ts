import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditAction, SessionRevokeReason } from '@prisma/client';
import { AuditWriter } from '../../platform/audit/audit-writer';
import { DomainError } from '../../platform/errors/domain-error';
import {
  hashPassword,
  normalizePassword,
  verifyPassword,
} from '../../platform/security/password';
import { findPasswordProblem } from '../../platform/security/password-policy';
import { Clock } from '../../platform/time/clock';
import { SessionService } from '../sessions/session.service';
import { isTemporaryPasswordExpired } from '../users/temporary-password';
import type { ChangePasswordDto } from './dto/change-password.dto';
import type { Principal } from './principal';
import { type SignedIn, SignInService } from './sign-in.service';
import { AttemptThrottle } from './throttle/attempt-throttle';
import { passwordChangeTargets } from './throttle/throttle-rules';

/** Смена собственного пароля, в том числе одноразового. */
@Injectable()
export class PasswordChangeService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly signIn: SignInService,
    private readonly sessions: SessionService,
    private readonly throttle: AttemptThrottle,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
  ) {}

  /** Завершает все сессии, в том числе текущую, и открывает новую: вход повторять не нужно. */
  async change(userId: string, dto: ChangePasswordDto): Promise<SignedIn> {
    const user = await this.verifyCurrentPassword(userId, dto.currentPassword);
    this.assertAcceptable(dto, user);

    // bcrypt медленный, поэтому хеш считается до транзакции
    const passwordHash = await hashPassword(dto.newPassword);
    return this.signIn.open({
      verified: user,
      rejectedAs: 'SESSION_EXPIRED',
      beforeOpen: async () => {
        await this.txHost.tx.user.update({
          where: { id: userId },
          data: { passwordHash, temporaryPasswordExpiresAt: null },
        });
        await this.sessions.revokeAll(
          userId,
          SessionRevokeReason.PASSWORD_CHANGED,
        );
        await this.audit.record({
          action: AuditAction.PASSWORD_CHANGE,
          entityType: 'User',
          entityId: userId,
        });
      },
    });
  }

  private async verifyCurrentPassword(
    userId: string,
    currentPassword: string,
  ): Promise<Principal> {
    const attempt = passwordChangeTargets(userId);
    await this.throttle.consume(attempt);
    const user = await this.signIn.findActive(userId);
    if (!(await verifyPassword(currentPassword, user.passwordHash))) {
      throw new DomainError('CURRENT_PASSWORD_INVALID');
    }
    await this.throttle.succeed(attempt);
    if (isTemporaryPasswordExpired(user, this.clock.now())) {
      throw new DomainError('TEMPORARY_PASSWORD_EXPIRED');
    }
    return user;
  }

  private assertAcceptable(dto: ChangePasswordDto, user: Principal): void {
    const { currentPassword, newPassword } = dto;
    if (normalizePassword(newPassword) === normalizePassword(currentPassword)) {
      throw new DomainError('PASSWORD_REUSED');
    }
    const personal = [user.email, user.fullName];
    const problem = findPasswordProblem(newPassword, personal);
    if (problem) throw new DomainError(problem);
  }
}
