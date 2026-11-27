import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './Button.module.css';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'md' | 'sm';
  icon?: ReactNode;
}

/** One button for the whole app, so every button looks and behaves the same. */
export function Button({ variant = 'secondary', size = 'md', icon, children, className, type = 'button', ...rest }: Props) {
  return (
    <button type={type} className={[styles.btn, styles[variant], styles[size], className].filter(Boolean).join(' ')} {...rest}>
      {icon}
      {children}
    </button>
  );
}
