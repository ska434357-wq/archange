import { useState } from 'react';
import { Bell, HelpCircle, Menu, X } from 'lucide-react';
import type { AppView } from '../types/bank';
import { useTripleClick } from '../utils/saasAuth';

interface TopBarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onQuickStart: () => void;
  onBrandTripleClick?: () => void;
  reviewCount: number;
  unreadNotifications?: number;
  onOpenNotifications?: () => void;
}

export function TopBar({
  activeView,
  onNavigate,
  onQuickStart,
  onBrandTripleClick,
  unreadNotifications = 0,
  onOpenNotifications,
}: TopBarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: { id: AppView; label: string }[] = [
    { id: 'dashboard', label: 'Tableau de bord' },
    { id: 'subjects', label: 'Matières' },
    { id: 'culture-generale', label: 'Culture G.' },
    { id: 'cadre-a', label: 'Cadre A' },
    { id: 'study', label: 'Fiches & Flash' },
    { id: 'exams', label: 'Concours Blancs' },
    { id: 'challenges', label: 'Défis · Cloud' },
    { id: 'ai', label: 'Concours+ AI' },
  ];

  const handleSelect = (id: AppView) => {
    setMobileOpen(false);
    onNavigate(id);
  };

  const handleBrandClick = useTripleClick(
    () => onBrandTripleClick?.(),
    () => handleSelect('dashboard')
  );

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line Brand Wordmark (triple-click opens hidden SaaS Admin console) */}
        <button
          type="button"
          onClick={handleBrandClick}
          className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 select-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-700"
        >
          Concours+
        </button>

        {/* Zone 2: concise single-line text nav links */}
        <nav
          aria-label="Navigation principale"
          className="hidden lg:flex items-center gap-4 xl:gap-5 text-sm font-medium text-slate-600"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-700 ${
                  isActive
                    ? 'text-slate-950 font-semibold'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-0.5 h-0.5 bg-sky-700"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Help + Notification Bell + 1 Primary CTA + Mobile Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleSelect('help')}
            aria-label="Aide et guide d'utilisation"
            title="Aide & Guide d'utilisation"
            className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 ${
              activeView === 'help'
                ? 'border-sky-300 bg-sky-50 text-sky-800'
                : 'border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <HelpCircle className="h-[18px] w-[18px]" />
          </button>

          {onOpenNotifications && (
            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label={
                unreadNotifications > 0
                  ? `Ouvrir les notifications (${unreadNotifications} non lues)`
                  : 'Ouvrir les notifications'
              }
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700"
            >
              <Bell className="h-[18px] w-[18px]" />
              {unreadNotifications > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-sky-700 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onQuickStart}
            className="hidden sm:inline-flex items-center justify-center rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-sky-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700"
          >
            Entraînement rapide
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
            aria-expanded={mobileOpen}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 lg:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 lg:hidden">
          <nav className="flex flex-col gap-1" aria-label="Navigation mobile">
            {navItems.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium ${
                    isActive
                      ? 'bg-sky-50 text-sky-800 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => handleSelect('help')}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium ${
                activeView === 'help'
                  ? 'bg-sky-50 text-sky-800 font-semibold'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>Aide & Guide d'utilisation</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onQuickStart();
              }}
              className="mt-2 w-full rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800"
            >
              Entraînement rapide
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
