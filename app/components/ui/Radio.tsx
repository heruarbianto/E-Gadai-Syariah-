'use client';

import * as React from 'react';
import { cn } from '@/app/lib/utils';
import { useId } from 'react';

export interface RadioOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface RadioGroupProps {
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: RadioOption[];
  label?: string;
  description?: string;
  error?: string;
  orientation?: 'horizontal' | 'vertical';
  className?: string;
  id?: string;
  disabled?: boolean;
  required?: boolean;
}

export function RadioGroup({
  name,
  value,
  onChange,
  options,
  label,
  description,
  error,
  orientation = 'vertical',
  className,
  id,
  ...props
}: RadioGroupProps) {
  const generatedId = useId();
  const groupId = id || `radio-group-${generatedId}`;
  const errorId = `${groupId}-error`;

  return (
    <fieldset className={cn('w-full', className)} {...props}>
      {(label || description) && (
        <div className="mb-3">
          {label && (
            <legend className="text-sm font-medium text-text-primary">{label}</legend>
          )}
          {description && (
            <p className="text-sm text-text-tertiary mt-0.5">{description}</p>
          )}
        </div>
      )}
      <div
        className={cn(
          'space-y-2',
          orientation === 'horizontal' && 'flex flex-wrap gap-4'
        )}
        role="radiogroup"
        aria-labelledby={label ? groupId : undefined}
        aria-describedby={error ? errorId : description ? `${groupId}-desc` : undefined}
      >
        {options.map((option) => (
          <RadioOptionComponent
            key={option.value}
            id={`${groupId}-${option.value}`}
            name={name}
            value={option.value}
            label={option.label}
            description={option.description}
            checked={value === option.value}
            onChange={onChange}
            disabled={option.disabled}
            orientation={orientation}
          />
        ))}
      </div>
      {error && (
        <p id={errorId} className="mt-2 text-sm text-status-error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

interface RadioOptionComponentProps {
  id: string;
  name: string;
  value: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (value: string) => void;
  disabled?: boolean;
  orientation: 'horizontal' | 'vertical';
}

function RadioOptionComponent({
  id,
  name,
  value,
  label,
  description,
  checked,
  onChange,
  disabled,
  orientation,
}: RadioOptionComponentProps) {
  return (
    <label
      className={cn(
        'flex items-start gap-3 cursor-pointer select-none transition-colors',
        orientation === 'horizontal' ? 'flex-1 min-w-[150px]' : '',
        disabled && 'opacity-50 cursor-not-allowed'
      )}
    >
      <input
        type="radio"
        id={id}
        name={name}
        value={value}
        checked={checked}
        onChange={() => !disabled && onChange(value)}
        disabled={disabled}
        className={cn(
          'peer h-4 w-4 shrink-0 mt-0.5 border border-border-subtle bg-bg-elevated text-brand-primary',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2',
          'checked:border-brand-primary',
          'transition-colors duration-150'
        )}
        aria-describedby={description ? `${id}-desc` : undefined}
      />
      <div className="flex-1">
        <span className={cn(
          'text-sm font-medium',
          disabled ? 'text-text-tertiary' : 'text-text-primary'
        )}>
          {label}
        </span>
        {description && (
          <p id={`${id}-desc`} className="text-sm text-text-tertiary mt-0.5">
            {description}
          </p>
        )}
      </div>
    </label>
  );
}

export interface RadioProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  description?: string;
}

const Radio = React.forwardRef<HTMLInputElement, RadioProps>(
  ({ className, label, description, id, ...props }, ref) => {
    const generatedId = useId();
    const radioId = id || `radio-${generatedId}`;

    return (
      <div className="flex items-start gap-3">
        <input
          type="radio"
          ref={ref}
          id={radioId}
          className={cn(
            'peer h-4 w-4 shrink-0 mt-0.5 border border-border-subtle bg-bg-elevated text-brand-primary',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2',
            'checked:border-brand-primary',
            'disabled:cursor-not-allowed disabled:opacity-50',
            'transition-colors duration-150',
            className
          )}
          {...props}
        />
        {(label || description) && (
          <div className="pt-0.5">
            {label && (
              <label
                htmlFor={radioId}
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
Radio.displayName = 'Radio';

export { Radio };