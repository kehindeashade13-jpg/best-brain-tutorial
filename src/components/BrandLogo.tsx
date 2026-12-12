import React from 'react';
import { Brain } from 'lucide-react';

interface BrandLogoProps {
  variant?: 'on-navy' | 'on-white';
  size?: 'sm' | 'md' | 'lg';
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'on-navy',
  size = 'md',
}) => {
  const textColor = variant === 'on-navy' ? 'text-white' : 'text-brand-navy';
  const iconSize =
    size === 'lg' ? 'w-7 h-7' : size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';
  const textSize =
    size === 'lg'
      ? 'text-xl sm:text-2xl'
      : size === 'sm'
      ? 'text-sm'
      : 'text-base sm:text-lg';

  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${textColor}`}>
      <Brain className={`${iconSize} shrink-0`} aria-hidden="true" />
      <span className={`${textSize} font-bold tracking-tight`}>BEST BRAIN TUTORIAL</span>
    </span>
  );
};
