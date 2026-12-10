'use client';

import * as React from 'react';
import { cn } from '@/app/lib/utils';

export interface LabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {
  required?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

const sizeStyles = {
  sm: 'text-xs',
  md: 'text-sm',
  lg: 'text-base',
};

const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  ({ className, required, size = 'md', children, ...props }, ref) => {
    return (
      <label
        ref={ref}
        className={cn(
          'block font-medium text-text-primary',
          sizeStyles[size],
          className
        )}
        {...props}
      >
        {children}
        {required && (
          <span className="text-status-error ml-0.5" aria-hidden="true">*</span>
        )}
      </label>
    );
  }
);
Label.displayName = 'Label';

export { Label };