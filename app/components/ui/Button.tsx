'use client';

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { motion, type HTMLMotionProps } from 'framer-motion';
import { cn } from '@/app/lib/utils';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'destructive' | 'outline';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
}

const baseStyles = `
  inline-flex items-center justify-center gap-2
  font-medium rounded-md
  transition-colors duration-200 ease
  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2
  disabled:opacity-50 disabled:cursor-not-allowed
  active:scale-[0.98]
  whitespace-nowrap
`;

const variantStyles = {
  primary: `
    bg-brand-primary text-text-inverse
    hover:bg-brand-primary-hover
    focus-visible:ring-brand-primary
    shadow-sm
  `,
  secondary: `
    bg-transparent text-text-primary border border-border-default
    hover:bg-bg-hover
    focus-visible:ring-border-focus
  `,
  ghost: `
    bg-transparent text-text-secondary
    hover:bg-bg-hover hover:text-text-primary
    focus-visible:ring-border-focus
  `,
  destructive: `
    bg-status-error text-text-inverse
    hover:bg-red-600
    focus-visible:ring-status-error
    shadow-sm
  `,
  outline: `
    bg-transparent text-brand-primary border border-brand-primary
    hover:bg-brand-primary-light
    focus-visible:ring-brand-primary
  `,
};

const sizeStyles = {
  sm: 'px-3 py-1.5 text-sm gap-1.5 h-8',
  md: 'px-4 py-2 text-base gap-2 h-10',
  lg: 'px-6 py-3 text-lg gap-2 h-12',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      children,
      variant = 'primary',
      size = 'md',
      isLoading = false,
      leftIcon,
      rightIcon,
      fullWidth = false,
      className,
      disabled,
      style,
      ...props
    },
    ref
  ) => {
    const isDisabled = disabled || isLoading;

    return (
      <button
        ref={ref}
        className={cn(
          baseStyles,
          variantStyles[variant],
          sizeStyles[size],
          fullWidth && 'w-full',
          className
        )}
        disabled={isDisabled}
        style={style as React.CSSProperties}
        {...props}
      >
        {isLoading ? (
          <svg
            className="animate-spin h-4 w-4"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="3"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </svg>
        ) : (
          <>
            {leftIcon && <span className="flex-shrink-0" aria-hidden="true">{leftIcon}</span>}
            {children}
            {rightIcon && <span className="flex-shrink-0" aria-hidden="true">{rightIcon}</span>}
          </>
        )}
      </button>
    );
  }
);

Button.displayName = 'Button';