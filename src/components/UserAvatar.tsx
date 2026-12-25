import React from 'react';
import { initials, profileGradient } from '../lib/discovery';

const SIZE_CLASSES: Record<string, string> = {
  xs: 'h-7 w-7 text-[10px]',
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-16 w-16 text-lg',
  xl: 'h-24 w-24 text-2xl',
  '2xl': 'h-28 w-28 text-4xl sm:h-36 sm:w-36 sm:text-5xl',
};

interface UserAvatarProps {
  name?: string | null;
  avatarUrl?: string | null;
  seed?: string;
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
  alt?: string;
}

export default function UserAvatar({
  name,
  avatarUrl,
  seed = '',
  size = 'md',
  className = '',
  alt,
}: UserAvatarProps) {
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={alt || `${name || 'Member'}'s profile photo`}
        loading="lazy"
        className={`shrink-0 rounded-full object-cover ${sizeClass} ${className}`}
      />
    );
  }
  return (
    <div
      aria-label={alt || `${name || 'Member'} avatar`}
      className={`on-brand flex shrink-0 select-none items-center justify-center rounded-full font-display font-bold text-white/90 ${sizeClass} ${className}`}
      style={{ background: profileGradient(seed || name || 'mingloo') }}
    >
      {initials(name)}
    </div>
  );
}
