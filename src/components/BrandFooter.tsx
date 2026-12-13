import React from 'react';

interface BrandFooterProps {
  variant?: 'on-navy' | 'on-surface';
}

export const BrandFooter: React.FC<BrandFooterProps> = ({ variant = 'on-surface' }) => {
  const currentYear = new Date().getFullYear();
  const isNavy = variant === 'on-navy';

  return (
    <footer
      className={`py-4 px-4 sm:px-6 border-t text-center ${
        isNavy
          ? 'border-white/15 text-white/85'
          : 'border-brand-navy/10 bg-brand-surface text-brand-navy/80'
      }`}
    >
      <p className="text-xs leading-snug">© {currentYear} BEST BRAIN TUTORIAL</p>
      <p
        className={`mt-0.5 text-[11px] italic leading-snug ${
          isNavy ? 'text-blue-200' : 'text-brand-navy/65'
        }`}
      >
        Trigger your inner genius
      </p>
    </footer>
  );
};
