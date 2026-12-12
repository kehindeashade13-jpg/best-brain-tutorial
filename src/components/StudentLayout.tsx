import React from 'react';
import { ClipboardCheck, LayoutDashboard, LogOut } from 'lucide-react';
import type { Profile } from '../types/database';
import { BrandLogo } from './BrandLogo';

export type StudentTab = 'available' | 'completed';

interface StudentLayoutProps {
  profile: Profile;
  activeTab: StudentTab;
  onSelectTab: (tab: StudentTab) => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

export const StudentLayout: React.FC<StudentLayoutProps> = ({
  profile,
  activeTab,
  onSelectTab,
  onSignOut,
  children,
}) => {
  return (
    <div className="min-h-screen bg-white flex flex-col pb-14 sm:pb-0">
      {/* Top Navigation Bar — Navy background with white active item */}
      <header className="sticky top-0 z-30 h-16 bg-brand-navy text-white border-b border-white/15">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => onSelectTab('available')}
            className="text-left whitespace-nowrap shrink-0"
          >
            <BrandLogo variant="on-navy" size="md" />
          </button>

          <nav aria-label="Student navigation" className="hidden sm:flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectTab('available')}
              className={`px-3.5 py-1.5 text-sm rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'available'
                  ? 'bg-white text-brand-navy font-semibold'
                  : 'text-white/90 font-medium hover:bg-brand-navy-hover hover:text-white'
              }`}
            >
              Available Exams
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('completed')}
              className={`px-3.5 py-1.5 text-sm rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'completed'
                  ? 'bg-white text-brand-navy font-semibold'
                  : 'text-white/90 font-medium hover:bg-brand-navy-hover hover:text-white'
              }`}
            >
              Completed Exams
            </button>
          </nav>

          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden md:block text-right">
              <div className="text-xs font-semibold text-white truncate max-w-[160px]">
                {profile.full_name}
              </div>
              {profile.matric_number && (
                <div className="text-[11px] font-mono text-white/75">{profile.matric_number}</div>
              )}
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-brand-navy bg-white hover:bg-brand-surface rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {children}
      </main>

      <footer className="py-4 px-6 border-t border-brand-navy/10 bg-brand-surface text-center text-xs text-brand-navy/70">
        © BEST BRAIN TUTORIAL
      </footer>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile student navigation"
        className="sm:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-brand-navy text-white border-t border-white/15 grid grid-cols-2 p-1.5 gap-1.5"
      >
        <button
          type="button"
          onClick={() => onSelectTab('available')}
          className={`flex items-center justify-center gap-2 text-xs rounded-lg transition-colors ${
            activeTab === 'available'
              ? 'bg-white text-brand-navy font-semibold'
              : 'text-white/90 font-medium hover:bg-brand-navy-hover'
          }`}
        >
          <LayoutDashboard className="w-4 h-4" />
          <span>Available</span>
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('completed')}
          className={`flex items-center justify-center gap-2 text-xs rounded-lg transition-colors ${
            activeTab === 'completed'
              ? 'bg-white text-brand-navy font-semibold'
              : 'text-white/90 font-medium hover:bg-brand-navy-hover'
          }`}
        >
          <ClipboardCheck className="w-4 h-4" />
          <span>Completed</span>
        </button>
      </nav>
    </div>
  );
};
