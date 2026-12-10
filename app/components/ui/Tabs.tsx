'use client';

import { useState, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/app/lib/utils';

export interface Tab {
  value: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  count?: number;
}

export interface TabsProps {
  tabs: Tab[];
  activeTab: string;
  onChange: (value: string) => void;
  variant?: 'line' | 'pills' | 'enclosed';
  fullWidth?: boolean;
  className?: string;
}

export function Tabs({
  tabs,
  activeTab,
  onChange,
  variant = 'line',
  fullWidth = false,
  className,
}: TabsProps) {
  const variantStyles = {
    line: `
      border-b border-border-subtle
      [&_[role="tab"]]:border-b-2 [&_[role="tab"]]:border-transparent
      [&_[role="tab"][aria-selected="true"]]:border-brand-primary [&_[role="tab"][aria-selected="true"]]:text-brand-primary
    `,
    pills: `
      bg-bg-surface p-1 rounded-lg
      [&_[role="tab"]]:rounded-md
      [&_[role="tab"][aria-selected="true"]]:bg-bg-elevated [&_[role="tab"][aria-selected="true"]]:shadow-sm [&_[role="tab"][aria-selected="true"]]:text-brand-primary
    `,
    enclosed: `
      bg-bg-surface rounded-lg p-1
      [&_[role="tab"]]:rounded-md
      [&_[role="tab"][aria-selected="true"]]:bg-bg-elevated [&_[role="tab"][aria-selected="true"]]:shadow-sm [&_[role="tab"][aria-selected="true"]]:text-brand-primary
    `,
  };

  const baseTabStyles = `
    inline-flex items-center justify-center gap-2
    px-4 py-2.5 text-sm font-medium
    text-text-secondary
    transition-all duration-200 ease
    focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2
    disabled:opacity-50 disabled:cursor-not-allowed
    whitespace-nowrap
  `;

  return (
    <div
      role="tablist"
      aria-label="Tab navigation"
      className={cn(
        'flex gap-1',
        variantStyles[variant],
        fullWidth && 'w-full',
        className
      )}
    >
      {tabs.map((tab) => (
        <button
          key={tab.value}
          role="tab"
          id={`tab-${tab.value}`}
          aria-selected={activeTab === tab.value}
          aria-controls={`panel-${tab.value}`}
          aria-disabled={tab.disabled}
          onClick={() => !tab.disabled && onChange(tab.value)}
          disabled={tab.disabled}
          className={cn(
            baseTabStyles,
            fullWidth && 'flex-1',
            variant === 'line' && '-mb-px',
          )}
        >
          {tab.icon && <span className="flex-shrink-0" aria-hidden="true">{tab.icon}</span>}
          {tab.label}
          {tab.count !== undefined && tab.count > 0 && (
            <span className={cn(
              'inline-flex items-center justify-center min-w-[1.25rem] h-5 rounded-full text-xs font-medium',
              activeTab === tab.value
                ? 'bg-brand-primary text-text-inverse'
                : 'bg-bg-hover text-text-tertiary'
            )}>
              {tab.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export interface TabPanelProps {
  value: string;
  activeTab: string;
  children: ReactNode;
  className?: string;
}

export function TabPanel({ value, activeTab, children, className }: TabPanelProps) {
  if (activeTab !== value) return null;

  return (
    <motion.div
      role="tabpanel"
      id={`panel-${value}`}
      aria-labelledby={`tab-${value}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className={cn('mt-4', className)}
    >
      {children}
    </motion.div>
  );
}