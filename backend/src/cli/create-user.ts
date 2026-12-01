import { parseCreateCommand } from './account-command';
import { runAccountCommand } from './run-account-command';

/**
 * Создаёт администратора, CEO или опер. директора с одноразовым паролем (SEC-9, §8.3):
 * пароль печатается один раз и действует 72 часа. Остальных создают в разделе «Пользователи».
 *
 *   node dist/cli/create-user.js --role CEO --email ivan@agency.kz --name "Иван Петров" \
 *     --reason "Первый запуск, согласовал Иван Петров"
 *
 * В разработке вместо «node dist/cli/create-user.js» — «npm run cli:create-user -w backend --».
 */
void runAccountCommand(parseCreateCommand);
