import React from 'react';
import {
  BookOpen,
  CalendarDays,
  Home,
  LineChart,
  Mic,
  Settings,
} from 'lucide-react';
import type { AppTab } from '../types/pace';

interface NavigationProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

const DESKTOP_LINKS: { id: AppTab; label: string }[] = [
  { id: 'home', label: 'Today' },
  { id: 'plan', label: 'Study Plan' },
  { id: 'syllabus', label: 'Syllabus' },
  { id: 'progress', label: 'Progress' },
  { id: 'settings', label: 'Settings' },
];

const MOBILE_TABS: { id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', label: 'Today', icon: Home },
  { id: 'plan', label: 'Plan', icon: CalendarDays },
  { id: 'mentor', label: 'Mentor', icon: Mic },
  { id: 'syllabus', label: 'Syllabus', icon: BookOpen },
  { id: 'progress', label: 'Progress', icon: LineChart },
];

const TAB_TITLES: Record<AppTab, string> = {
  home: 'Today',
  mentor: 'Talk to PACE',
  plan: 'Study Plan',
  syllabus: 'NEET Syllabus',
  progress: 'Progress',
  settings: 'Settings',
};

export const TopNavigation: React.FC<NavigationProps> = ({
  activeTab,
  onSelectTab,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E7E5E0] bg-[#F8F7F4]/92 backdrop-blur-md">
      {/* Desktop 3-zone top bar */}
      <div className="mx-auto hidden h-16 max-w-6xl items-center justify-between gap-8 px-6 md:flex">
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="font-display text-xl font-bold tracking-tight text-[#1E2554] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4355D6] rounded"
        >
          PACE
        </button>

        <nav aria-label="Primary navigation" className="flex items-center gap-7">
          {DESKTOP_LINKS.map((link) => {
            const isActive = activeTab === link.id;
            return (
              <button
                key={link.id}
                type="button"
                onClick={() => onSelectTab(link.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4355D6] rounded ${
                  isActive
                    ? 'text-[#1E2554]'
                    : 'text-[#5A6070] hover:text-[#1A1D26]'
                }`}
              >
                {link.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-[#4355D6]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={() => onSelectTab('mentor')}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4355D6] focus-visible:ring-offset-2 ${
              activeTab === 'mentor'
                ? 'bg-[#1E2554] text-white'
                : 'bg-[#4355D6] text-white hover:bg-[#3746BC]'
            }`}
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
            <span>Talk to PACE</span>
          </button>
        </div>
      </div>

      {/* Mobile compact 52px top bar */}
      <div className="flex h-[52px] items-center justify-between px-4 md:hidden">
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="font-display text-lg font-bold tracking-tight text-[#1E2554] whitespace-nowrap shrink-0 min-h-[44px] flex items-center"
        >
          PACE
        </button>

        <span className="truncate text-sm font-semibold text-[#1A1D26]">
          {TAB_TITLES[activeTab]}
        </span>

        <button
          type="button"
          onClick={() => onSelectTab('settings')}
          aria-label="Open Settings"
          aria-current={activeTab === 'settings' ? 'page' : undefined}
          className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl transition-colors ${
            activeTab === 'settings'
              ? 'bg-[#EEF0FD] text-[#4355D6]'
              : 'text-[#5A6070] hover:bg-black/5'
          }`}
        >
          <Settings className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
};

export const MobileBottomNav: React.FC<NavigationProps> = ({
  activeTab,
  onSelectTab,
}) => {
  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#E7E5E0] bg-white/95 backdrop-blur-md pb-safe md:hidden"
    >
      <div className="grid h-16 grid-cols-5 items-center px-1">
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          const isMentor = tab.id === 'mentor';
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
                isActive
                  ? 'text-[#4355D6]'
                  : 'text-[#646A7A] hover:text-[#1A1D26]'
              }`}
            >
              <span
                className={`flex h-7 w-11 items-center justify-center rounded-xl transition-colors ${
                  isMentor
                    ? isActive
                      ? 'bg-[#4355D6] text-white'
                      : 'bg-[#EEF0FD] text-[#4355D6]'
                    : isActive
                      ? 'bg-[#EEF0FD] text-[#4355D6]'
                      : ''
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-[11px] font-medium leading-tight">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
