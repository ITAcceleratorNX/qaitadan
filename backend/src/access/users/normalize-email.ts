/**
 * Email хранится обрезанным и в нижнем регистре: это же проверяет БД (ck_users_email_normalized),
 * поэтому UNIQUE(email) и поиск при входе не зависят от регистра (SEC-12).
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
