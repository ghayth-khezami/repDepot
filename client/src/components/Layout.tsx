import { ReactNode } from 'react';
import Sidebar, { isNavActive } from './Sidebar';
import { useAuth } from '../context/AuthContext';
import { PostLoginLoadingOverlay } from './PostLoginLoadingOverlay';
import { AutoFieldMic } from './Dictation';
import { Link, useLocation } from 'react-router-dom';
import { Home, Package, ScanLine, ShoppingCart, Users } from 'lucide-react';
import NotificationCenter from './NotificationCenter';
import ThemeToggle from './ThemeToggle';
import DouchetteListener from './DouchetteListener';
// Assistant vocal repDepot : désactivé pour ce déploiement (le service Python n'est pas encore en production).
// import AssistantOrb from '../features/assistant/AssistantOrb';
import { cn } from '../lib/cn';
import { Blobs } from './ui';

interface LayoutProps {
  children: ReactNode;
}

const mobileNav = [
  { path: '/', label: 'Accueil', icon: Home },
  { path: '/depots/nouveau', label: 'Déposants', icon: Users },
  { path: '/scan', label: 'Scanner', icon: ScanLine, raised: true },
  { path: '/products', label: 'Produits', icon: Package },
  { path: '/commands', label: 'Commandes', icon: ShoppingCart },
] as const;

/** Mobile bottom navigation (≤ 768px): Accueil, Déposants, raised centre "Scanner", Produits, Commandes. */
function MobileTabBar() {
  const { pathname } = useLocation();
  return (
    <nav
      aria-label="Navigation rapide"
      className="bd-glass fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 grid grid-cols-5 items-end rounded-[28px] border px-1.5 pb-1.5 pt-1 md:hidden"
    >
      {mobileNav.map((item) => {
        const Icon = item.icon;
        const active = isNavActive(pathname, item.path);
        if ('raised' in item && item.raised) {
          return (
            <Link
              key={item.path}
              to={item.path}
              aria-current={active ? 'page' : undefined}
              className="bd-focus -mt-7 flex flex-col items-center gap-1 rounded-2xl text-[11px] font-extrabold text-bd-ink"
            >
              <span
                className={cn(
                  'bd-active flex h-14 w-14 items-center justify-center rounded-full ring-4 ring-white/70 transition active:scale-95 dark:ring-white/10',
                  active && 'scale-105',
                )}
              >
                <Icon size={26} strokeWidth={2.2} aria-hidden />
              </span>
              <span>{item.label}</span>
            </Link>
          );
        }
        return (
          <Link
            key={item.path}
            to={item.path}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'bd-focus flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-2xl text-[11px] font-extrabold transition',
              active ? 'bd-active' : 'text-bd-muted',
            )}
          >
            <Icon size={22} strokeWidth={2} aria-hidden />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

const Layout = ({ children }: LayoutProps) => {
  const { showWelcomeOverlay } = useAuth();
  const { pathname } = useLocation();

  return (
    <div className="relative isolate flex h-[100dvh] bg-bd-bg md:gap-2">
      <Blobs />
      <Sidebar />
      <main className="relative flex flex-1 flex-col overflow-hidden">
        <PostLoginLoadingOverlay isOpen={showWelcomeOverlay} />
        {/* ONE bell (one websocket) + the dark-mode switch, always top-right (phone: opposite the menu). */}
        <div className="fixed right-3 top-3 z-50 flex items-center gap-2 md:right-8 md:top-2.5">
          <ThemeToggle />
          <NotificationCenter />
        </div>
        <div className="bo-page flex-1 overflow-y-auto pt-16 md:pt-0">
          {/* Desktop: slim bar under the fixed buttons */}
          <div aria-hidden className="sticky top-0 z-30 hidden h-16 bg-gradient-to-b from-bd-bg/70 to-transparent backdrop-blur-[6px] md:block" />
          <div key={pathname} className="bd-anim-page p-4 pb-32 md:px-8 md:pb-8 md:pt-0">{children}</div>
        </div>
        <AutoFieldMic />
        <DouchetteListener />
        {/* <AssistantOrb /> */}
        <MobileTabBar />
      </main>
    </div>
  );
};

export default Layout;
