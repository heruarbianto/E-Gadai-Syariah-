'use client';

import { useState, useRef, useEffect, useId } from 'react';
import { motion } from 'framer-motion';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { cn } from '@/app/lib/utils';
import { Button } from '@/app/components/ui/Button';
import { Input } from '@/app/components/ui/Input';

export interface DatePickerProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  value?: string;
  onChange?: (value: string) => void;
  label?: string;
  error?: string;
  helperText?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  minDate?: string;
  maxDate?: string;
  showTime?: boolean;
}

export function DatePicker({
  value,
  onChange,
  label,
  error,
  helperText,
  placeholder = 'Pilih tanggal',
  disabled = false,
  required = false,
  minDate,
  maxDate,
  showTime = false,
  id,
  className,
  ...props
}: DatePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(value ? new Date(value) : null);
  const [viewMonth, setViewMonth] = useState<Date>(selectedDate || new Date());
  const inputRef = useRef<HTMLInputElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const generatedId = useId();
  const inputId = id || generatedId;

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (value) {
      const date = new Date(value);
      if (!isNaN(date.getTime())) {
        setSelectedDate(date);
        setViewMonth(date);
      }
    } else {
      setSelectedDate(null);
    }
  }, [value]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        if (inputRef.current && !inputRef.current.contains(event.target as Node)) {
          setIsOpen(false);
        }
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const formatDate = (date: Date): string => {
    return date.toISOString().split('T')[0];
  };

  const handleDateSelect = (date: Date) => {
    setSelectedDate(date);
    setIsOpen(false);
    const formatted = formatDate(date);
    onChange?.(formatted);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (val && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
      const date = new Date(val);
      if (!isNaN(date.getTime())) {
        setSelectedDate(date);
        setViewMonth(date);
        onChange?.(val);
      }
    } else if (!val) {
      setSelectedDate(null);
      onChange?.('');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    if (!selectedDate) return;

    const newDate = new Date(selectedDate);
    switch (e.key) {
      case 'ArrowLeft':
        e.preventDefault();
        newDate.setDate(newDate.getDate() - 1);
        break;
      case 'ArrowRight':
        e.preventDefault();
        newDate.setDate(newDate.getDate() + 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        newDate.setDate(newDate.getDate() - 7);
        break;
      case 'ArrowDown':
        e.preventDefault();
        newDate.setDate(newDate.getDate() + 7);
        break;
      case 'Enter':
        e.preventDefault();
        handleDateSelect(selectedDate);
        return;
      case 'Escape':
        setIsOpen(false);
        return;
      default:
        return;
    }

    if (!minDate || newDate >= new Date(minDate)) {
      if (!maxDate || newDate <= new Date(maxDate)) {
        setSelectedDate(newDate);
        setViewMonth(newDate);
      }
    }
  };

  const daysInMonth = (month: number, year: number) => new Date(year, month + 1, 0).getDate();
  const firstDayOfMonth = (month: number, year: number) => new Date(year, month, 1).getDay();

  const currentMonth = viewMonth.getMonth();
  const currentYear = viewMonth.getFullYear();
  const daysCount = daysInMonth(currentMonth, currentYear);
  const firstDay = firstDayOfMonth(currentMonth, currentYear);
  const prevMonthDays = daysInMonth(currentMonth - 1, currentYear);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const minDateObj = minDate ? new Date(minDate) : null;
  if (minDateObj) minDateObj.setHours(0, 0, 0, 0);

  const maxDateObj = maxDate ? new Date(maxDate) : null;
  if (maxDateObj) maxDateObj.setHours(0, 0, 0, 0);

  const isDayDisabled = (day: number, monthOffset: number) => {
    const date = new Date(currentYear, currentMonth + monthOffset, day);
    date.setHours(0, 0, 0, 0);
    if (minDateObj && date < minDateObj) return true;
    if (maxDateObj && date > maxDateObj) return true;
    return false;
  };

  const monthNames = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  return (
    <div className={cn('w-full', className)} ref={pickerRef}>
      {label && (
        <label htmlFor={inputId} className="block text-sm font-medium text-text-primary mb-1.5">
          {label} {required && <span className="text-status-error">*</span>}
        </label>
      )}

      <div className="relative">
        <Input
          ref={inputRef}
          id={inputId}
          type="text"
          value={value || ''}
          onChange={handleInputChange}
          onClick={() => !disabled && setIsOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          error={error}
          helperText={helperText}
          className="pr-10"
          readOnly
          {...props}
        />
        <button
          type="button"
          onClick={() => !disabled && setIsOpen(!isOpen)}
          disabled={disabled}
          className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-text-tertiary hover:text-text-primary transition-colors disabled:opacity-50"
          aria-label="Buka kalender"
          aria-expanded={isOpen}
        >
          <Calendar className="h-5 w-5" />
        </button>

        {value && !disabled && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedDate(null);
              onChange?.('');
            }}
            className="absolute right-10 top-1/2 -translate-y-1/2 p-1 text-text-tertiary hover:text-status-error transition-colors"
            aria-label="Hapus tanggal"
          >
            <X className="h-4 w-4" />
          </button>
        )}

        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            className="absolute z-50 mt-2 w-64 bg-bg-elevated border border-border-subtle rounded-xl shadow-lg overflow-hidden"
            role="dialog"
            aria-label="Pilih tanggal"
          >
            <div className="flex items-center justify-between p-3 border-b border-border-subtle">
              <button
                type="button"
                onClick={() => setViewMonth(new Date(currentYear, currentMonth - 1, 1))}
                className="p-1.5 rounded-lg text-text-secondary hover:text-text-primary hover:bg-bg-hover transition-colors"
                aria-label="Bulan sebelumnya"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <span className="font-medium text-text-primary">
                {monthNames[currentMonth]} {currentYear}
              </span>
              <button
                type="button"
                onClick={() => setViewMonth(new Date(currentYear, currentMonth + 1, 1))}
                className="p-1.5 rounded-lg text-text-secondary hover:text-text-primary hover:bg-bg-hover transition-colors"
                aria-label="Bulan berikutnya"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-0.5 p-2">
              {['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'].map((day) => (
                <div key={day} className="text-center text-xs font-medium text-text-tertiary py-1">
                  {day}
                </div>
              ))}

              {Array.from({ length: firstDay }, (_, i) => {
                const day = prevMonthDays - firstDay + i + 1;
                return (
                  <button
                    key={`prev-${i}`}
                    type="button"
                    onClick={() => handleDateSelect(new Date(currentYear, currentMonth - 1, day))}
                    disabled={isDayDisabled(day, -1)}
                    className={cn(
                      'w-full h-9 rounded-lg text-sm text-text-tertiary/50',
                      'hover:bg-bg-hover transition-colors',
                      'disabled:cursor-not-allowed disabled:opacity-30'
                    )}
                    aria-label={`${day} ${monthNames[currentMonth - 1]} ${currentYear}`}
                  >
                    {day}
                  </button>
                );
              })}

              {Array.from({ length: daysCount }, (_, i) => {
                const day = i + 1;
                const date = new Date(currentYear, currentMonth, day);
                date.setHours(0, 0, 0, 0);
                const isSelected = selectedDate ? date.getTime() === selectedDate.getTime() : false;
                const isToday = date.getTime() === today.getTime();
                const disabled = isDayDisabled(day, 0);

                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => handleDateSelect(date)}
                    disabled={disabled}
                    className={cn(
                      'w-full h-9 rounded-lg text-sm font-medium transition-all',
                      isSelected
                        ? 'bg-brand-primary text-brand-primary-fg'
                        : isToday
                        ? 'bg-brand-primary/10 text-brand-primary ring-2 ring-brand-primary/20'
                        : 'text-text-primary hover:bg-bg-hover',
                      disabled && 'text-text-tertiary/50 cursor-not-allowed hover:bg-transparent'
                    )}
                    aria-label={`${day} ${monthNames[currentMonth]} ${currentYear}`}
                    aria-selected={isSelected}
                    aria-current={isToday ? 'date' : undefined}
                  >
                    {day}
                  </button>
                );
              })}

              {Array.from({ length: 42 - firstDay - daysCount }, (_, i) => {
                const day = i + 1;
                return (
                  <button
                    key={`next-${i}`}
                    type="button"
                    onClick={() => handleDateSelect(new Date(currentYear, currentMonth + 1, day))}
                    disabled={isDayDisabled(day, 1)}
                    className={cn(
                      'w-full h-9 rounded-lg text-sm text-text-tertiary/50',
                      'hover:bg-bg-hover transition-colors',
                      'disabled:cursor-not-allowed disabled:opacity-30'
                    )}
                    aria-label={`${day} ${monthNames[currentMonth + 1]} ${currentYear}`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            <div className="p-2 border-t border-border-subtle flex justify-between">
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setSelectedDate(now);
                  setViewMonth(now);
                }}
                className="text-sm text-brand-primary hover:underline"
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-sm text-text-secondary hover:text-text-primary"
              >
                Tutup
              </button>
            </div>
          </motion.div>
        )}
      </div>

      {error && (
        <p className="mt-1.5 text-sm text-status-error" role="alert">{error}</p>
      )}
    </div>
  );
}