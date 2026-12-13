import React from 'react';
import { Brain } from 'lucide-react';

interface BrandLogoProps {
  variant?: 'on-navy' | 'on-white';
  size?: 'sm' | 'md' | 'lg';
  centered?: boolean;
  showYear?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'on-navy',
  size = 'md',
  centered = false,
  showYear = false,
}) => {
  const textColor = variant === 'on-navy' ? 'text-white' : 'text-brand-navy';
  const mottoColor = variant === 'on-navy' ? 'text-blue-200' : 'text-brand-navy/75';

  const iconSize =
    size === 'lg'
      ? 'w-7 h-7 sm:w-8 sm:h-8'
      : size === 'sm'
      ? 'w-5 h-5'
      : 'w-5 h-5 sm:w-6 sm:h-6';

  const textSize =
    size === 'lg'
      ? 'text-base sm:text-xl'
      : size === 'sm'
      ? 'text-[13px] sm:text-sm'
      : 'text-xs sm:text-base';

  const mottoSize =
    size === 'lg'
      ? 'text-xs sm:text-sm'
      : size === 'sm'
      ? 'text-[10px] sm:text-[11px]'
      : 'text-[10px] sm:text-xs';

  return (
    <span
      className={`inline-flex items-center gap-2 sm:gap-2.5 min-w-0 max-w-full ${
        centered ? 'justify-center text-left' : ''
      } ${textColor}`}
    >
      <Brain className={`${iconSize} shrink-0`} aria-hidden="true" />
      <span className="flex flex-col min-w-0 leading-tight">
        <span className={`${textSize} font-bold tracking-tight leading-snug`}>
          BEST BRAIN TUTORIAL
          {showYear && (
            <>
              {' '}
              <span className="whitespace-nowrap">2027</span>
            </>
          )}
        </span>
        <span className={`${mottoSize} italic font-normal leading-tight ${mottoColor}`}>
          Trigger your inner genius
        </span>
      </span>
    </span>
  );
};
