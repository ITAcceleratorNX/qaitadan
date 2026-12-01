import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { UserWithPassword } from '../access/users/account-changes.service';
import { ServerAccounts } from '../access/users/server-accounts.service';
import { UsersModule } from '../access/users/users.module';
import { AuditModule } from '../platform/audit/audit.module';
import { AppConfigModule } from '../platform/config/config.module';
import { RequestContextModule } from '../platform/context/request-context.module';
import { PrismaModule } from '../platform/database/prisma.module';
import { DomainError } from '../platform/errors/domain-error';
import { ERRORS } from '../platform/errors/error-catalog';
import { TimeModule } from '../platform/time/time.module';
import type { AccountCommand } from './account-command';

/** Только то, что нужно для учётных записей: без HTTP и бизнес-модулей. */
@Module({
  imports: [
    AppConfigModule,
    RequestContextModule,
    TimeModule,
    AuditModule,
    PrismaModule,
    UsersModule,
  ],
})
class AccountCliModule {}

export async function executeAccountCommand(
  accounts: ServerAccounts,
  command: AccountCommand,
): Promise<string[]> {
  const { email, reason } = command;
  switch (command.action) {
    case 'create':
      return summarize(
        accounts,
        await accounts.create(reason, {
          email,
          fullName: command.name,
          role: command.role,
        }),
      );
    case 'grant-role':
      return summarize(
        accounts,
        await accounts.grantRole(
          reason,
          email,
          command.role,
          command.directions,
        ),
      );
    case 'revoke-role':
      return summarize(
        accounts,
        await accounts.revokeRole(reason, email, command.role),
      );
    case 'reset-password':
      return summarize(accounts, await accounts.resetPassword(reason, email));
    case 'deactivate':
    case 'activate': {
      const isActive = command.action === 'activate';
      const user = await accounts.setActive(reason, email, isActive);
      return summarize(accounts, { user, oneTimePassword: null });
    }
  }
}

async function summarize(
  accounts: ServerAccounts,
  { user, oneTimePassword }: UserWithPassword,
): Promise<string[]> {
  const lines = [
    `User:   ${user.fullName} <${user.email}>`,
    `Roles:  ${(await accounts.describeRoles(user.roles)) || 'none'}`,
    `Status: ${user.isActive ? 'active' : 'deactivated'}`,
  ];
  return oneTimePassword
    ? [
        ...lines,
        `One-time password: ${oneTimePassword}`,
        'It is shown only once, is not stored and must be changed within 72 hours.',
      ]
    : lines;
}

function messageOf(error: unknown): string {
  if (error instanceof DomainError) return ERRORS[error.code].message;
  return error instanceof Error ? error.message : String(error);
}

/** Точка входа команд create-user и manage-user. */
export async function runAccountCommand(
  parse: (args: readonly string[]) => AccountCommand,
): Promise<void> {
  try {
    const command = parse(process.argv.slice(2));
    const context = await NestFactory.createApplicationContext(
      AccountCliModule,
      { logger: ['error', 'warn'], abortOnError: false },
    );
    try {
      const lines = await executeAccountCommand(
        context.get(ServerAccounts, { strict: false }),
        command,
      );
      console.log(lines.join('\n'));
    } finally {
      await context.close();
    }
  } catch (error) {
    console.error(messageOf(error));
    process.exitCode = 1;
  }
}
