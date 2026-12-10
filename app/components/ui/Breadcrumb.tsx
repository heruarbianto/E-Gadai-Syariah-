'use client';

import { type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { ChevronRight, Home } from 'lucide-react';
import { cn } from '@/app/lib/utils';

export interface BreadcrumbItem {
  label: string;
  href?: string;
  icon?: ReactNode;
}

export interface BreadcrumbProps {
  items: BreadcrumbItem[];
  separator?: ReactNode;
  className?: string;
}

export function Breadcrumb({ items, separator, className }: BreadcrumbProps) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Breadcrumb"
      className={cn('flex items-center gap-1.5 text-sm', className)}
    >
      <ol className="flex items-center gap-1.5 flex-wrap">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          const isActive = isLast && !item.href;

          return (
            <li key={item.label} className="flex items-center gap-1.5">
              {index > 0 && (
                <span
                  className={cn(
                    'flex-shrink-0 text-text-tertiary',
                    'h-4 w-4'
                  )}
                  aria-hidden="true"
                >
                  {separator || <ChevronRight className="h-4 w-4" />}
                </span>
              )}
              {item.href && !isActive ? (
                <Link
                  href={item.href}
                  className={cn(
                    'flex items-center gap-1.5',
                    'text-text-secondary hover:text-text-primary',
                    'transition-colors duration-150',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 rounded-md'
                  )}
                  aria-current={isActive ? 'page' : undefined}
                >
                  {item.icon && <span className="flex-shrink-0" aria-hidden="true">{item.icon}</span>}
                  <span>{item.label}</span>
                </Link>
              ) : (
                <span
                  className={cn(
                    'flex items-center gap-1.5',
                    isActive ? 'text-text-primary font-medium' : 'text-text-tertiary'
                  )}
                  aria-current={isActive ? 'page' : undefined}
                >
                  {item.icon && <span className="flex-shrink-0" aria-hidden="true">{item.icon}</span>}
                  <span>{item.label}</span>
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function HomeBreadcrumb({ href = '/' }: { href?: string }) {
  return (
    <Link
      href={href}
      className="p-1.5 rounded-md text-text-tertiary hover:text-text-primary hover:bg-bg-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
      aria-label="Beranda"
    >
      <Home className="h-4 w-4" aria-hidden="true" />
    </Link>
  );
}