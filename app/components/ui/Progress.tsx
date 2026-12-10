'use client';

import { cn } from '@/app/lib/utils';

export interface ProgressProps {
  value: number;
  max?: number;
  className?: string;
  showLabel?: boolean;
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'default' | 'success' | 'warning' | 'error';
  animated?: boolean;
  striped?: boolean;
}

const sizeStyles = {
  sm: 'h-1.5',
  md: 'h-2',
  lg: 'h-3',
};

const variantStyles = {
  default: 'bg-brand-primary',
  success: 'bg-status-success',
  warning: 'bg-status-warning',
  error: 'bg-status-error',
};

export function Progress({
  value,
  max = 100,
  className,
  showLabel = false,
  label,
  size = 'md',
  variant = 'default',
  animated = false,
  striped = false,
}: ProgressProps) {
  const percentage = Math.min(Math.max((value / max) * 100, 0), 100);
  const displayLabel = label || `${Math.round(percentage)}%`;

  return (
    <div className={cn('w-full', className)}>
      {(showLabel || label) && (
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-sm font-medium text-text-primary">{displayLabel}</span>
          {showLabel && !label && (
            <span className="text-sm text-text-tertiary font-mono">{Math.round(percentage)}%</span>
          )}
        </div>
      )}
      <div
        className={cn(
          'w-full rounded-full bg-bg-surface overflow-hidden',
          sizeStyles[size]
        )}
        role="progressbar"
        aria-valuenow={Math.round(percentage)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <div
          className={cn(
            'h-full rounded-full transition-all duration-500 ease-out',
            variantStyles[variant],
            striped && 'bg-[linear-gradient(45deg,rgba(255,255,255,.15)_25%,transparent_25%,transparent_50%,rgba(255,255,255,.15)_50%,rgba(255,255,255,.15)_75%,transparent_75%,transparent)] bg-[size:1rem_1rem]',
            animated && 'animate-[progress-stripe_1s_linear_infinite]'
          )}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}

export interface CircularProgressProps {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  className?: string;
  showLabel?: boolean;
  label?: string;
  variant?: 'default' | 'success' | 'warning' | 'error';
}

const circularVariantStyles = {
  default: 'text-brand-primary',
  success: 'text-status-success',
  warning: 'text-status-warning',
  error: 'text-status-error',
};

export function CircularProgress({
  value,
  max = 100,
  size = 64,
  strokeWidth = 6,
  className,
  showLabel = true,
  label,
  variant = 'default',
}: CircularProgressProps) {
  const percentage = Math.min(Math.max((value / max) * 100, 0), 100);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percentage / 100) * circumference;
  const displayLabel = label || `${Math.round(percentage)}%`;

  return (
    <div className={cn('relative inline-flex items-center justify-center', className)} style={{ width: size, height: size }}>
      <svg className="transform -rotate-90" width={size} height={size}>
        <circle
          className="text-bg-surface"
          strokeWidth={strokeWidth}
          stroke="currentColor"
          fill="transparent"
          r={radius}
          cx={size / 2}
          cy={size / 2}
        />
        <circle
          className={cn(
            'transition-all duration-500 ease-out',
            circularVariantStyles[variant]
          )}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          stroke="currentColor"
          fill="transparent"
          r={radius}
          cx={size / 2}
          cy={size / 2}
        />
      </svg>
      {showLabel && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-sm font-bold text-text-primary">{displayLabel}</span>
        </div>
      )}
    </div>
  );
}

export interface StepProgressProps {
  steps: number;
  currentStep: number;
  labels?: string[];
  className?: string;
  variant?: 'default' | 'success' | 'warning';
  orientation?: 'horizontal' | 'vertical';
}

export function StepProgress({
  steps,
  currentStep,
  labels = [],
  className,
  variant = 'default',
  orientation = 'horizontal',
}: StepProgressProps) {
  const variantColors = {
    default: 'text-brand-primary bg-brand-primary border-brand-primary',
    success: 'text-status-success bg-status-success border-status-success',
    warning: 'text-status-warning bg-status-warning border-status-warning',
  };

  const colors = variantColors[variant];

  return (
    <div className={cn('w-full', className)}>
      <div className={cn(
        'flex items-center',
        orientation === 'horizontal' ? 'justify-between' : 'flex-col gap-4 items-start'
      )}>
        {Array.from({ length: steps }, (_, i) => {
          const step = i + 1;
          const isCompleted = step < currentStep;
          const isCurrent = step === currentStep;
          const isPending = step > currentStep;

          return (
            <div key={step} className={cn('flex items-center', orientation === 'vertical' ? 'flex-col' : 'flex-1')}>
              {orientation === 'horizontal' && step < steps && (
                <div className={cn(
                  'absolute top-5 left-1/2 w-full h-0.5 -translate-x-1/2 z-0',
                  isCompleted ? 'bg-brand-primary' : 'bg-border-subtle'
                )} />
              )}

              <div className={cn(
                'relative z-10 flex items-center justify-center w-10 h-10 rounded-full border-2 transition-all',
                isCompleted ? 'bg-brand-primary border-brand-primary text-brand-primary-fg' :
                isCurrent ? `bg-${colors.split(' ')[1]} border-${colors.split(' ')[2]} text-${colors.split(' ')[0].replace('text-', '')}-fg` :
                'bg-bg-elevated border-border-subtle text-text-tertiary'
              )}>
                {isCompleted ? (
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  <span className="font-medium">{step}</span>
                )}
              </div>

              {labels[i] && (
                <span className={cn(
                  'text-sm font-medium mt-2 text-center',
                  orientation === 'vertical' ? 'mt-0 ml-14' : '',
                  isCurrent ? 'text-text-primary' : 'text-text-tertiary'
                )}>
                  {labels[i]}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}