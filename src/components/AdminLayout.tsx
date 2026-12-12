import React, { useState } from 'react';
import {
  ClipboardList,
  FileText,
  BarChart3,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import type { Profile } from '../types/database';
import { BrandLogo } from './BrandLogo';

export type AdminTab = 'exams' | 'questions' | 'submissions';

interface AdminLayoutProps {
  profile: Profile;
  activeTab: AdminTab;
  onSelectTab: (tab: AdminTab) => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({
  profile,
  activeTab,
  onSelectTab,
  onSignOut,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'exams', label: 'Exams', icon: <ClipboardList className="w-4 h-4 shrink-0" /> },
    { id: 'questions', label: 'Question Bank', icon: <FileText className="w-4 h-4 shrink-0" /> },
    { id: 'submissions', label: 'Submissions & Results', icon: <BarChart3 className="w-4 h-4 shrink-0" /> },
  ];

  const handleSelect = (tab: AdminTab) => {
    onSelectTab(tab);
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen bg-white flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-brand-navy text-white px-4 flex items-center justify-between gap-4">
        <BrandLogo variant="on-navy" size="sm" />
        <button
          type="button"
          onClick={() => setMobileOpen((o) => !o)}
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className="p-2 rounded-lg text-white hover:bg-brand-navy-hover transition-colors"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>

      {/* Mobile Drawer Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-brand-navy/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Navy Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-brand-navy text-white flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-5 border-b border-white/15 flex items-center">
            <BrandLogo variant="on-navy" size="sm" />
          </div>

          <div className="px-5 py-4 border-b border-white/15">
            <p className="text-xs font-medium text-white/70">Administrator</p>
            <p className="text-sm font-semibold text-white truncate mt-0.5">{profile.full_name}</p>
            <p className="text-xs text-white/75 truncate">{profile.email}</p>
          </div>

          <nav aria-label="Admin navigation" className="p-3 space-y-1.5">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-brand-navy font-semibold'
                      : 'text-white/90 font-medium hover:bg-brand-navy-hover hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-3 border-t border-white/15">
          <button
            type="button"
            onClick={onSignOut}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-white/90 hover:bg-brand-navy-hover hover:text-white transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content + Footer */}
      <div className="flex-1 min-w-0 flex flex-col bg-white">
        <main className="flex-1">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">{children}</div>
        </main>
        <footer className="py-4 px-6 border-t border-brand-navy/10 bg-brand-surface text-center text-xs text-brand-navy/70">
          © BEST BRAIN TUTORIAL
        </footer>
      </div>
    </div>
  );
};
