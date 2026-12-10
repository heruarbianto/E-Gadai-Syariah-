'use client';

import * as React from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/app/lib/utils';

export interface CheckboxProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  description?: string;
}

const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, label, description, id, ...props }, ref) => {
    const checkboxId = id || `checkbox-${Math.random().toString(36).substr(2, 9)}`;

    return (
      <div className="flex items-start gap-3">
        <div className="relative flex items-center justify-center flex-shrink-0">
          <input
            type="checkbox"
            ref={ref}
            id={checkboxId}
            className={cn(
              'peer h-4 w-4 shrink-0 rounded-sm border border-border-subtle bg-bg-elevated text-brand-primary',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2',
              'disabled:cursor-not-allowed disabled:opacity-50',
              'transition-colors duration-150',
              'checked:bg-brand-primary checked:border-brand-primary',
              'checked:[&>svg]:opacity-100 checked:[&>svg]:scale-100',
              className
            )}
            {...props}
          />
          <Check
            className={cn(
              'absolute h-3.5 w-3.5 text-text-inverse opacity-0 scale-50',
              'transition-all duration-150 ease-out'
            )}
            strokeWidth={3}
          />
        </div>
        {(label || description) && (
          <div className="pt-0.5">
            {label && (
              <label
                htmlFor={checkboxId}
                className={cn(
                  'text-sm font-medium cursor-pointer select-none',
                  props.disabled ? 'text-text-tertiary' : 'text-text-primary'
                )}
              >
                {label}
              </label>
            )}
            {description && (
              <p className="text-sm text-text-tertiary mt-0.5">{description}</p>
            )}
          </div>
        )}
      </div>
    );
  }
);
Checkbox.displayName = 'Checkbox';

export { Checkbox };