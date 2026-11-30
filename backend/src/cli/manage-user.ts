import { parseManageCommand } from './account-command';
import { runAccountCommand } from './run-account-command';

/**
 * Управляет учётными записями администратора, CEO и опер. директора: через API это
 * запрещено (§6.1 плана, №27). Так же их срочно отключают, например при взломе.
 *
 *   node dist/cli/manage-user.js grant-role --email aida@agency.kz --role OPERATIONS_DIRECTOR \
 *     --reason "Назначена приказом №12, согласовал CEO"
 *   node dist/cli/manage-user.js deactivate --email ivan@agency.kz --reason "Украден ноутбук"
 *
 * В разработке вместо «node dist/cli/manage-user.js» — «npm run cli:manage-user -w backend --».
 */
void runAccountCommand(parseManageCommand);
