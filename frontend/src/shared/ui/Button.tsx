import type { ButtonHTMLAttributes } from 'react';
import { Icon, type IconName } from './Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md';

type Look = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
  className?: string;
};

/** Классы кнопки. Нужны и ссылке, которая выглядит как кнопка. */
export function buttonClass({
  variant = 'primary',
  size = 'md',
  iconOnly = false,
  className = '',
}: Look = {}) {
  return [
    'btn',
    variant !== 'primary' && `btn-${variant}`,
    size === 'sm' && 'btn-sm',
    iconOnly && 'btn-icon',
    className,
  ]
    .filter(Boolean)
    .join(' ');
}

export type ButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'type'
> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Действие выполняется: кнопка недоступна и показывает индикатор */
  loading?: boolean;
  icon?: IconName;
  /** По умолчанию button: случайно отправить форму нельзя */
  type?: 'button' | 'submit' | 'reset';
};

export function Button({
  variant,
  size,
  loading = false,
  icon,
  type = 'button',
  disabled,
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      className={buttonClass({
        variant,
        size,
        iconOnly: !children,
        className,
      })}
      disabled={disabled === true || loading}
      aria-busy={loading || undefined}
    >
      {loading ? (
        <span className="spinner" aria-hidden="true" />
      ) : (
        icon && <Icon name={icon} />
      )}
      {children}
    </button>
  );
}

/** Кнопка с одной иконкой. Подпись нужна диктору и всплывает при наведении. */
export function IconButton({
  icon,
  label,
  ...rest
}: Omit<ButtonProps, 'children' | 'icon'> & { icon: IconName; label: string }) {
  return <Button {...rest} icon={icon} aria-label={label} title={label} />;
}
