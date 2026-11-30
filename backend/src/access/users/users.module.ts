import { Module } from '@nestjs/common';
import { SessionsModule } from '../sessions/sessions.module';
import { AccountChanges } from './account-changes.service';
import { ServerAccounts } from './server-accounts.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [SessionsModule],
  controllers: [UsersController],
  providers: [AccountChanges, UsersService, ServerAccounts],
  exports: [ServerAccounts],
})
export class UsersModule {}
