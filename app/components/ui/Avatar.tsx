'use client';

import { type ReactNode } from 'react';
import { cn } from '@/app/lib/utils';

export interface AvatarProps {
  src?: string | null;
  alt?: string;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  shape?: 'circle' | 'square';
  status?: 'online' | 'offline' | 'busy' | 'away';
  className?: string;
}

const sizeStyles = {
  xs: 'h-6 w-6 text-xs',
  sm: 'h-8 w-8 text-sm',
  md: 'h-10 w-10 text-base',
  lg: 'h-12 w-12 text-lg',
  xl: 'h-16 w-16 text-xl',
};

const statusSizeStyles = {
  xs: 'h-1.5 w-1.5',
  sm: 'h-2 w-2',
  md: 'h-2.5 w-2.5',
  lg: 'h-3 w-3',
  xl: 'h-4 w-4',
};

const statusColors = {
  online: 'bg-status-success',
  offline: 'bg-border-strong',
  busy: 'bg-status-error',
  away: 'bg-status-warning',
};

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

function getColorFromName(name: string): string {
  const colors = [
    'bg-brand-primary',
    'bg-brand-secondary',
    'bg-brand-tertiary',
    'bg-status-success',
    'bg-status-warning',
    'bg-status-info',
    'bg-status-error',
    'bg-purple-500',
    'bg-pink-500',
    'bg-indigo-500',
    'bg-teal-500',
    'bg-cyan-500',
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
}

export function Avatar({
  src,
  alt,
  name,
  size = 'md',
  shape = 'circle',
  status,
  className,
}: AvatarProps) {
  const shapeClass = shape === 'circle' ? 'rounded-full' : 'rounded-lg';
  const hasImage = src && src.length > 0;

  return (
    <div className={cn('relative inline-flex shrink-0', className)}>
      {hasImage ? (
        <img
          src={src}
          alt={alt || name || 'Avatar'}
          className={cn(
            'object-cover',
            sizeStyles[size],
            shapeClass
          )}
        />
      ) : (
        <div
          className={cn(
            'inline-flex items-center justify-center font-medium text-text-inverse',
            sizeStyles[size],
            shapeClass,
            getColorFromName(name || 'User')
          )}
          aria-label={name || 'User avatar'}
        >
          {name ? getInitials(name) : '?'}
        </div>
      )}
      {status && (
        <span
          className={cn(
            'absolute bottom-0 right-0 border-2 border-bg-canvas',
            statusSizeStyles[size],
            'rounded-full',
            statusColors[status]
          )}
          aria-label={status}
        />
      )}
    </div>
  );
}

export interface AvatarGroupProps {
  avatars: Array<{
    src?: string | null;
    alt?: string;
    name?: string;
  }>;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  max?: number;
  className?: string;
}

export function AvatarGroup({ avatars, size = 'md', max = 5, className }: AvatarGroupProps) {
  const visibleAvatars = avatars.slice(0, max);
  const remainingCount = avatars.length - max;

  const overlapStyles = {
    xs: '-ml-1.5',
    sm: '-ml-2',
    md: '-ml-2.5',
    lg: '-ml-3',
    xl: '-ml-4',
  };

  return (
    <div className={cn('flex items-center', className)} aria-label={`${avatars.length} users`}>
      {visibleAvatars.map((avatar, index) => (
        <Avatar
          key={`${avatar.name}-${index}`}
          src={avatar.src}
          alt={avatar.alt}
          name={avatar.name}
          size={size}
          className={cn(index > 0 && overlapStyles[size])}
        />
      ))}
      {remainingCount > 0 && (
        <div
          className={cn(
            'inline-flex items-center justify-center font-medium text-text-secondary bg-bg-surface border-2 border-bg-canvas',
            sizeStyles[size],
            'rounded-full',
            overlapStyles[size]
          )}
          aria-label={`${remainingCount} more users`}
        >
          +{remainingCount}
        </div>
      )}
    </div>
  );
}