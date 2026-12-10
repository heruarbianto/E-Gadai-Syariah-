'use client';

import { useState, useRef, useEffect, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, Check } from 'lucide-react';
import { cn } from '@/app/lib/utils';
import { zIndex } from '@/app/lib/design-system';

export interface DropdownOption<T = string> {
  value: T;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  danger?: boolean;
}

export interface DropdownProps<T = string> {
  trigger: ReactNode;
  options: DropdownOption<T>[];
  onSelect: (value: T) => void;
  placeholder?: string;
  value?: T;
  disabled?: boolean;
  align?: 'left' | 'right';
  width?: 'trigger' | 'auto' | number;
}

export function Dropdown<T = string>({
  trigger,
  options,
  onSelect,
  placeholder,
  value,
  disabled = false,
  align = 'left',
  width = 'trigger',
}: DropdownProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isOpen) return;

      if (event.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const selectedOption = options.find((opt) => opt.value === value);

  return (
    <div className="relative inline-block" ref={dropdownRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        className={cn(
          'inline-flex items-center justify-between gap-2 w-full rounded-md border bg-bg-input px-4 py-2.5 text-base text-text-primary',
          'transition-colors duration-200 ease',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:border-brand-primary',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          'hover:border-border-strong',
          value ? 'border-border-default' : 'border-border-subtle placeholder:text-text-tertiary'
        )}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={placeholder || 'Pilih opsi'}
      >
        <span className="truncate flex-1 text-left">
          {value ? selectedOption?.label : placeholder}
        </span>
        <ChevronDown
          className={cn(
            'h-4 w-4 text-text-tertiary flex-shrink-0 transition-transform duration-200',
            isOpen && 'rotate-180'
          )}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            className={cn(
              'absolute z-[100] mt-1.5 rounded-md bg-bg-elevated border border-border-subtle shadow-lg',
              'min-w-[200px] max-h-60 overflow-auto',
              align === 'right' ? 'right-0' : 'left-0',
              width === 'trigger' ? 'w-full' : width === 'auto' ? 'w-auto' : `w-[${width}px]`
            )}
            role="listbox"
            aria-label={placeholder || 'Opsi'}
          >
            {options.map((option) => (
              <button
                key={String(option.value)}
                type="button"
                onClick={() => {
                  if (!option.disabled) {
                    onSelect(option.value);
                    setIsOpen(false);
                  }
                }}
                disabled={option.disabled}
                role="option"
                aria-selected={value === option.value}
                aria-disabled={option.disabled}
                className={cn(
                  'w-full px-4 py-2.5 text-base text-left transition-colors duration-150',
                  'focus:outline-none focus:bg-bg-hover',
                  option.disabled && 'opacity-50 cursor-not-allowed',
                  option.danger && 'text-status-error hover:bg-status-error-bg',
                  value === option.value && 'bg-brand-primary-light text-brand-primary'
                )}
              >
                <div className="flex items-center gap-3">
                  {option.icon && <span className="flex-shrink-0">{option.icon}</span>}
                  <span className="truncate flex-1">{option.label}</span>
                  {value === option.value && <Check className="h-4 w-4 flex-shrink-0" aria-hidden="true" />}
                </div>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export interface MenuItemProps {
  label: string;
  icon?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
  shortcut?: string;
}

export function MenuItem({ label, icon, onClick, disabled = false, danger = false, shortcut }: MenuItemProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'w-full px-4 py-2.5 text-base text-left gap-3 transition-colors duration-150',
        'focus:outline-none focus:bg-bg-hover',
        disabled && 'opacity-50 cursor-not-allowed',
        danger && 'text-status-error hover:bg-status-error-bg',
        'hover:bg-bg-hover'
      )}
    >
      <div className="flex items-center gap-3">
        {icon && <span className="flex-shrink-0">{icon}</span>}
        <span className="truncate flex-1">{label}</span>
        {shortcut && <span className="text-xs text-text-tertiary font-mono">{shortcut}</span>}
      </div>
    </button>
  );
}

export function MenuDivider() {
  return <hr className="my-1 border-border-subtle" role="separator" />;
}