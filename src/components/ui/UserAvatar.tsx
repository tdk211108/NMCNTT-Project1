'use client';

import { useState } from 'react';
import { getProfileInitials } from '@/lib/format';

interface UserAvatarProps {
  src?: string | null;
  name: string;
  className: string;
  fallbackClassName: string;
  testId?: string;
}

function AvatarContent({ src, name, fallbackClassName }: Pick<UserAvatarProps, 'src' | 'name' | 'fallbackClassName'>) {
  const [failed, setFailed] = useState(false);

  return src && !failed ? (
    <img src={src} alt="" className="h-full w-full object-cover" onError={() => setFailed(true)} />
  ) : (
    <span className={`font-display font-bold ${fallbackClassName}`}>
      {getProfileInitials(name)}
    </span>
  );
}

export function UserAvatar({ src, name, className, fallbackClassName, testId }: UserAvatarProps) {
  return (
    <span
      aria-hidden="true"
      data-testid={testId}
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full border-border-strong ${className}`}
    >
      <AvatarContent key={src} src={src} name={name} fallbackClassName={fallbackClassName} />
    </span>
  );
}
