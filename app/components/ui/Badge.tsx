'use client';

import { type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/app/lib/utils';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'primary' | 'success' | 'warning' | 'error' | 'info';
  size?: 'sm' | 'md' | 'lg';
  dot?: boolean;
}

const variantStyles = {
  default: 'bg-bg-surface text-text-secondary border border-border-subtle',
  primary: 'bg-brand-primary-light text-brand-primary',
  success: 'bg-status-success-bg text-status-success',
  warning: 'bg-status-warning-bg text-status-warning',
  error: 'bg-status-error-bg text-status-error',
  info: 'bg-status-info-bg text-status-info',
};

const sizeStyles = {
  sm: 'px-2 py-0.5 text-xs gap-1',
  md: 'px-2.5 py-1 text-xs gap-1.5',
  lg: 'px-3 py-1 text-sm gap-2',
};

const dotColors = {
  default: 'bg-border-strong',
  primary: 'bg-brand-primary',
  success: 'bg-status-success',
  warning: 'bg-status-warning',
  error: 'bg-status-error',
  info: 'bg-status-info',
};

export function Badge({
  variant = 'default',
  size = 'md',
  dot = false,
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center font-medium rounded-full',
        variantStyles[variant],
        sizeStyles[size],
        className
      )}
      {...props}
    >
      {dot && (
        <span
          className={cn(
            'rounded-full',
            size === 'sm' && 'w-1.5 h-1.5',
            size === 'md' && 'w-2 h-2',
            size === 'lg' && 'w-2.5 h-2.5',
            dotColors[variant]
          )}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}

export interface StatusBadgeProps {
  status: 'pending' | 'approved' | 'rejected' | 'completed' | 'cancelled' | 'active' | 'inactive' | 'draft';
  size?: 'sm' | 'md' | 'lg';
}

const statusConfig: Record<StatusBadgeProps['status'], { variant: BadgeProps['variant']; label: string; dot: boolean }> = {
  pending: { variant: 'warning', label: 'Menunggu', dot: true },
  approved: { variant: 'success', label: 'Disetujui', dot: true },
  rejected: { variant: 'error', label: 'Ditolak', dot: true },
  completed: { variant: 'primary', label: 'Selesai', dot: true },
  cancelled: { variant: 'default', label: 'Dibatalkan', dot: true },
  active: { variant: 'success', label: 'Aktif', dot: true },
  inactive: { variant: 'default', label: 'Tidak Aktif', dot: false },
  draft: { variant: 'info', label: 'Draft', dot: true },
};

export function StatusBadge({ status, size = 'md' }: StatusBadgeProps) {
  const config = statusConfig[status];
  return <Badge variant={config.variant} size={size} dot={config.dot}>{config.label}</Badge>;
}