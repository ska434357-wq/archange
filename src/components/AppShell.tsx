import { useState, type ReactNode } from 'react';
import {
  ArrowRight,
  Bell,
  BookOpen,
  Briefcase,
  Cloud,
  FileText,
  Globe,
  HelpCircle,
  Home,
  Layers,
  LayoutGrid,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type { AppView } from '../types/bank';
import { useTripleClick } from '../utils/saasAuth';

interface AppShellProps {
  activeView: AppView;
  isDark: boolean;
  reviewCount: number;
  unreadNotifications: number;
  immersive?: boolean;
  onNavigate: (view: AppView) => void;
  onQuickStart: () => void;
  onToggleTheme: () => void;
  onOpenNotifications: () => void;
  onBrandTripleClick: () => void;
  children: ReactNode;
}

interface NavEntry {
  id: AppView;
  label: string;
  shortLabel?: string;
  icon: typeof Home;
  badge?: number;
}

const VIEW_TITLES: Record<AppView, string> = {
  dashboard: 'Tableau de bord',
  subjects: 'Matières & Disciplines',
  'culture-generale': 'Culture Générale',
  'cadre-a': 'Concours Professionnels · Cadre A',
  study: 'Fiches mémos & Flashcards',
  exams: 'Concours Blancs',
  challenges: 'Défis & Synchronisation Cloud',
  ai: 'Concours+ AI',
  explorer: 'Explorateur des QCM',
  review: 'Carnet de révision',
  help: 'Aide & Guide d’utilisation',
  session: 'Session d’entraînement',
};

export function AppShell({
  activeView,
  isDark,
  reviewCount,
  unreadNotifications,
  immersive = false,
  onNavigate,
  onQuickStart,
  onToggleTheme,
  onOpenNotifications,
  onBrandTripleClick,
  children,
}: AppShellProps) {
  const [moreOpen, setMoreOpen] = useState(false);

  const handleSelect = (id: AppView) => {
    setMoreOpen(false);
    onNavigate(id);
  };

  const handleBrandClick = useTripleClick(
    () => onBrandTripleClick(),
    () => handleSelect('dashboard')
  );

  const essentialItems: NavEntry[] = [
    { id: 'dashboard', label: 'Tableau de bord', icon: Home },
    { id: 'subjects', label: 'Matières', icon: Layers },
    { id: 'exams', label: 'Concours Blancs', icon: FileText },
    { id: 'study', label: 'Fiches & Flash', icon: BookOpen },
  ];

  const moduleItems: NavEntry[] = [
    { id: 'culture-generale', label: 'Culture Générale', icon: Globe },
    { id: 'cadre-a', label: 'Cadre A · MEF', icon: Briefcase },
    { id: 'challenges', label: 'Défis & Cloud', icon: Cloud },
    { id: 'ai', label: 'Concours+ AI', icon: Sparkles },
  ];

  const utilityItems: NavEntry[] = [
    {
      id: 'review',
      label: 'Carnet de révision',
      icon: RotateCcw,
      badge: reviewCount > 0 ? reviewCount : undefined,
    },
    { id: 'help', label: 'Aide & guide', icon: HelpCircle },
  ];

  const mobilePrimary: NavEntry[] = [
    { id: 'dashboard', label: 'Accueil', icon: Home },
    { id: 'subjects', label: 'Matières', icon: Layers },
    { id: 'exams', label: 'Blancs', icon: FileText },
    { id: 'culture-generale', label: 'Culture G.', icon: Globe },
  ];

  const moreActive = ['cadre-a', 'study', 'challenges', 'ai', 'explorer', 'review', 'help'].includes(activeView);

  if (immersive) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
          <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
            <button
              type="button"
              onClick={handleBrandClick}
              className="font-display text-lg font-bold tracking-tight text-slate-950 select-none"
            >
              Concours+
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={isDark ? 'Passer en mode clair' : 'Passer en mode sombre'}
                title={isDark ? 'Mode clair' : 'Mode sombre'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100"
              >
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </header>
        <div className="flex-1">{children}</div>
      </div>
    );
  }

  const renderSidebarGroup = (title: string, items: NavEntry[]) => (
    <div className="space-y-1">
      <p className="px-3 pb-1 text-[11px] font-medium tracking-wide text-slate-400">
        {title}
      </p>
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = activeView === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleSelect(item.id)}
            className={`group flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 ${
              isActive
                ? 'bg-sky-50 font-semibold text-sky-800'
                : 'font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-950'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Icon
                className={`h-[17px] w-[17px] shrink-0 ${
                  isActive ? 'text-sky-700' : 'text-slate-400 group-hover:text-slate-600'
                }`}
              />
              <span className="truncate">{item.label}</span>
            </span>
            {item.badge !== undefined && (
              <span className="font-mono text-[11px] font-medium text-ochre-700 tabular-nums">
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Fixed Sidebar */}
      <aside
        aria-label="Navigation principale"
        className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col sticky top-0 h-screen border-r border-slate-200 bg-white"
      >
        {/* Brand header (triple-click opens hidden SaaS Admin console) */}
        <div className="flex h-16 items-center px-5 border-b border-slate-200">
          <button
            type="button"
            onClick={handleBrandClick}
            className="flex flex-col items-start text-left select-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-700"
          >
            <span className="font-display text-xl font-bold tracking-tight text-slate-950 leading-none">
              Concours+
            </span>
            <span className="mt-1 text-[11px] font-medium text-slate-400 leading-none">
              DIGISOLIA · Burkina Faso
            </span>
          </button>
        </div>

        {/* Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
          {renderSidebarGroup('Essentiel', essentialItems)}
          {renderSidebarGroup('Modules', moduleItems)}
          {renderSidebarGroup('Outils', utilityItems)}
        </nav>

        {/* Bottom Primary CTA & Theme Toggle */}
        <div className="border-t border-slate-200 p-4 space-y-2.5">
          <button
            type="button"
            onClick={onQuickStart}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700"
          >
            <span>Série rapide</span>
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span>{isDark ? 'Mode clair (Ivoire)' : 'Mode sombre (Soir)'}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Slim Contextual Header */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
          <div className="flex h-14 sm:h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 min-w-0">
              {/* Mobile Brand Wordmark */}
              <button
                type="button"
                onClick={handleBrandClick}
                className="font-display text-lg font-bold tracking-tight text-slate-950 whitespace-nowrap select-none lg:hidden"
              >
                Concours+
              </button>
              {/* Desktop Section Title */}
              <span className="hidden lg:block font-display text-lg font-semibold text-slate-900 truncate">
                {VIEW_TITLES[activeView] || 'Tableau de bord'}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={isDark ? 'Passer en mode clair' : 'Passer en mode sombre'}
                title={isDark ? 'Mode clair' : 'Mode sombre'}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700"
              >
                {isDark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
              </button>

              <button
                type="button"
                onClick={onOpenNotifications}
                aria-label={
                  unreadNotifications > 0
                    ? `Ouvrir les notifications (${unreadNotifications} non lues)`
                    : 'Ouvrir les notifications'
                }
                className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700"
              >
                <Bell className="h-[18px] w-[18px]" />
                {unreadNotifications > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-ochre-600 px-1 font-mono text-[10px] font-semibold text-white tabular-nums">
                    {unreadNotifications > 9 ? '9+' : unreadNotifications}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={onQuickStart}
                className="hidden sm:inline-flex lg:hidden items-center gap-1.5 rounded-lg bg-sky-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-800 whitespace-nowrap"
              >
                <span>Série rapide</span>
              </button>
            </div>
          </div>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 pb-20 lg:pb-0">{children}</div>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Navigation mobile"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-sm pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className="grid h-16 grid-cols-5">
          {mobilePrimary.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] transition-colors ${
                  isActive
                    ? 'font-semibold text-sky-700'
                    : 'font-medium text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="h-[19px] w-[19px]" />
                <span className="truncate max-w-full px-1">{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] transition-colors ${
              moreActive || moreOpen
                ? 'font-semibold text-sky-700'
                : 'font-medium text-slate-500 hover:text-slate-900'
            }`}
          >
            <LayoutGrid className="h-[19px] w-[19px]" />
            <span>Plus</span>
          </button>
        </div>
      </nav>

      {/* Mobile Slide-Up Sheet for Additional Modules */}
      {moreOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tous les modules"
          className="fixed inset-0 z-50 flex items-end bg-slate-950/45 backdrop-blur-xs lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMoreOpen(false);
          }}
        >
          <div className="w-full rounded-t-2xl border-t border-slate-200 bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-950">
                Modules & outils
              </h2>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Fermer le menu"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {[...moduleItems.filter((i) => i.id !== 'culture-generale'), essentialItems[3], ...utilityItems].map(
                (item) => {
                  const Icon = item.icon;
                  const isActive = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelect(item.id)}
                      className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-3 text-left text-sm transition-colors ${
                        isActive
                          ? 'border-sky-300 bg-sky-50 font-semibold text-sky-800'
                          : 'border-slate-200 bg-white font-medium text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0 text-sky-700" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                }
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onQuickStart();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-700 px-4 py-3 text-sm font-semibold text-white hover:bg-sky-800"
            >
              <span>Lancer une série rapide (15 QCM)</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
