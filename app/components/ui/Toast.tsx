'use client';

import * as React from 'react';
import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, CheckCircle2, AlertCircle, Info, AlertTriangle } from 'lucide-react';
import { cn } from '@/app/lib/utils';

export type ToastType = 'success' | 'error' | 'warning' | 'info' | 'default';

export interface ToastProps {
  id: string;
  type: ToastType;
  title: string;
  description?: string;
  duration?: number;
  onClose: (id: string) => void;
  action?: {
    label: string;
    onClick: () => void;
  };
}

const typeStyles: Record<ToastType, { bg: string; icon: React.ReactNode; border: string }> = {
  success: {
    bg: 'bg-status-success-bg',
    icon: <CheckCircle2 className="h-5 w-5 text-status-success" />,
    border: 'border-status-success/30',
  },
  error: {
    bg: 'bg-status-error-bg',
    icon: <AlertCircle className="h-5 w-5 text-status-error" />,
    border: 'border-status-error/30',
  },
  warning: {
    bg: 'bg-status-warning-bg',
    icon: <AlertTriangle className="h-5 w-5 text-status-warning" />,
    border: 'border-status-warning/30',
  },
  info: {
    bg: 'bg-status-info-bg',
    icon: <Info className="h-5 w-5 text-status-info" />,
    border: 'border-status-info/30',
  },
  default: {
    bg: 'bg-bg-elevated',
    icon: <Info className="h-5 w-5 text-text-tertiary" />,
    border: 'border-border-subtle',
  },
};

export function Toast({
  id,
  type,
  title,
  description,
  duration = 5000,
  onClose,
  action,
}: ToastProps) {
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsVisible(false);
      setTimeout(() => onClose(id), 300);
    }, duration);

    return () => clearTimeout(timer);
  }, [duration, id, onClose]);

  const style = typeStyles[type];

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          initial={{ opacity: 0, x: 300, scale: 0.95 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: 300, scale: 0.95 }}
          transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          className={cn(
            'relative flex items-start gap-3 p-4 rounded-xl border shadow-lg',
            'min-w-[320px] max-w-md',
            style.bg,
            style.border
          )}
          role="alert"
          aria-live="polite"
        >
          <div className="flex-shrink-0 mt-0.5">{style.icon}</div>
          <div className="flex-1 min-w-0">
            <p className="font-medium text-text-primary">{title}</p>
            {description && (
              <p className="text-sm text-text-secondary mt-1">{description}</p>
            )}
            {action && (
              <button
                onClick={() => {
                  action.onClick();
                  setIsVisible(false);
                  setTimeout(() => onClose(id), 300);
                }}
                className="mt-3 text-sm font-medium text-brand-primary hover:underline"
              >
                {action.label}
              </button>
            )}
          </div>
          <button
            onClick={() => {
              setIsVisible(false);
              setTimeout(() => onClose(id), 300);
            }}
            className="flex-shrink-0 p-1 text-text-tertiary hover:text-text-primary transition-colors rounded-lg hover:bg-bg-surface/50"
            aria-label="Tutup notifikasi"
          >
            <X className="h-4 w-4" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export interface ToastContainerProps {
  toasts: Array<ToastProps & { onClose: (id: string) => void }>;
  position?: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' | 'top-center' | 'bottom-center';
}

const positionStyles: Record<NonNullable<ToastContainerProps['position']>, string> = {
  'top-right': 'top-4 right-4',
  'top-left': 'top-4 left-4',
  'bottom-right': 'bottom-4 right-4',
  'bottom-left': 'bottom-4 left-4',
  'top-center': 'top-4 left-1/2 -translate-x-1/2',
  'bottom-center': 'bottom-4 left-1/2 -translate-x-1/2',
};

export function ToastContainer({ toasts, position = 'top-right' }: ToastContainerProps) {
  return (
    <div
      className={cn(
        'fixed z-[9999] flex flex-col gap-3 pointer-events-none',
        positionStyles[position]
      )}
      aria-live="polite"
      aria-atomic="true"
    >
      {toasts.map((toast) => (
        <div key={toast.id} className="pointer-events-auto w-full max-w-md">
          <Toast {...toast} />
        </div>
      ))}
    </div>
  );
}

interface ToastContextType {
  toasts: Array<ToastProps & { onClose: (id: string) => void }>;
  showToast: (toast: Omit<ToastProps, 'id' | 'onClose'>) => string;
  hideToast: (id: string) => void;
}

const ToastContext = React.createContext<ToastContextType | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Array<ToastProps & { onClose: (id: string) => void }>>([]);

  const hideToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, [setToasts]);

  const showToast = useCallback((toast: Omit<ToastProps, 'id' | 'onClose'>) => {
    const id = Math.random().toString(36).substr(2, 9);
    const newToast = {
      ...toast,
      id,
      onClose: hideToast,
    };
    setToasts((prev) => [...prev, newToast]);
    return id;
  }, [setToasts, hideToast]);

  return (
    <ToastContext.Provider value={{ toasts, showToast, hideToast }}>
      {children}
      <ToastContainer toasts={toasts} />
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = React.useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
}

export const toast = {
  success: (title: string, options?: { description?: string; duration?: number; action?: ToastProps['action'] }) => {
    console.log('Toast success:', title, options);
  },
  error: (title: string, options?: { description?: string; duration?: number; action?: ToastProps['action'] }) => {
    console.log('Toast error:', title, options);
  },
  warning: (title: string, options?: { description?: string; duration?: number; action?: ToastProps['action'] }) => {
    console.log('Toast warning:', title, options);
  },
  info: (title: string, options?: { description?: string; duration?: number; action?: ToastProps['action'] }) => {
    console.log('Toast info:', title, options);
  },
};