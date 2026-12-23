import type { ReactNode } from 'react';
import { AlertCircleIcon, AlertTriangleIcon, CheckCircleIcon, InfoIcon } from './icons';

export type AlertVariant = 'error' | 'warning' | 'info' | 'success';

interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
}

export function Alert({ variant = 'error', title, children, action }: AlertProps) {
  const Icon =
    variant === 'error'
      ? AlertCircleIcon
      : variant === 'warning'
        ? AlertTriangleIcon
        : variant === 'success'
          ? CheckCircleIcon
          : InfoIcon;
  return (
    <div className={`alert alert-${variant}`} role={variant === 'error' ? 'alert' : 'status'}>
      <span className="alert-icon" aria-hidden="true">
        <Icon />
      </span>
      <div className="alert-body">
        {title && <p className="alert-title">{title}</p>}
        <div className="alert-text">{children}</div>
        {action && <div className="alert-action">{action}</div>}
      </div>
    </div>
  );
}
