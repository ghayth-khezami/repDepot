import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  FolderTree,
  ShoppingCart,
  LogOut,
  Menu,
  X,
  Clock,
  MessageSquare,
  Mail,
  ShieldCheck,
  ScanBarcode,
  Users,
  UserRound,
  Settings2,
  Plus,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { cn } from '../lib/cn';
import InstallAppButton from './InstallAppButton';
import depotLogo from '../depot.jpg';

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
}

/** Always visible. */
export const mainItems: NavItem[] = [
  { path: '/', label: 'Tableau de Bord', icon: LayoutDashboard },
  { path: '/depots/nouveau', label: 'Déposants', icon: Users },
  { path: '/products', label: 'Produits', icon: Package },
  { path: '/clients', label: 'Clients', icon: UserRound },
  { path: '/commands', label: 'Commandes', icon: ShoppingCart },
  { path: '/categories', label: 'Catégories', icon: FolderTree },
];

/** "Plus" accordion. Coups de cœur = the ♥ on each product (no separate page in the menu). */
export const moreItems: NavItem[] = [
  { path: '/scan', label: 'Scanner', icon: ScanBarcode },
  { path: '/youtube', label: 'Boutique & YouTube', icon: Settings2 },
  { path: '/horaires', label: 'Horaires', icon: Clock },
  { path: '/avis-clients', label: 'Avis clients', icon: MessageSquare },
  { path: '/newsletter', label: 'Newsletter', icon: Mail },
  { path: '/users', label: 'Utilisateurs', icon: ShieldCheck },
];

export const menuItems: NavItem[] = [...mainItems, ...moreItems];

/** Already in the mobile bottom bar → hidden from the mobile drawer (still shown on desktop). */
const IN_BOTTOM_BAR = new Set(['/', '/depots/nouveau', '/scan', '/products', '/commands']);

export function isNavActive(pathname: string, path: string) {
  if (path === '/') return pathname === '/';
  return pathname === path || pathname.startsWith(`${path}/`);
}

function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      to={item.path}
      aria-current={active ? 'page' : undefined}
      title={item.label}
      className={cn(
        'bd-focus group flex w-[84px] flex-col items-center justify-center gap-1 rounded-[22px] border px-1.5 pb-2 pt-2.5 text-center transition duration-200 active:scale-95',
        IN_BOTTOM_BAR.has(item.path) && 'max-md:hidden',
        active ? 'bd-active border-white/30' : 'bd-glass text-bd-ink hover:-translate-y-0.5',
      )}
    >
      <Icon className={cn('h-[26px] w-[26px] shrink-0 transition', active ? 'text-white' : 'text-bd-violet group-hover:scale-110')} strokeWidth={2} aria-hidden />
      <span className={cn('text-[12px] font-extrabold leading-tight', active ? 'text-white' : 'text-bd-ink')}>{item.label}</span>
    </Link>
  );
}

/** Rail link in the "+" menu (secondary pages, install, logout). */
function MenuLink({ item, active, onClick }: { item: NavItem; active: boolean; onClick: () => void }) {
  const Icon = item.icon;
  return (
    <Link
      to={item.path}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cn('bd-focus flex min-h-[44px] items-center gap-3 rounded-2xl px-3 text-[14px] font-bold transition', active ? 'bd-active' : 'text-bd-ink hover:bg-white/50 dark:hover:bg-white/10')}
    >
      <Icon className={cn('h-5 w-5 shrink-0', active ? 'text-white' : 'text-bd-violet')} aria-hidden />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

/**
 * Navigation rail (no classic sidebar): logo, one glass tile per page (icon + label, the selected one
 * purple with light text), and a round "+" that opens the other pages, the app install and logout.
 */
const Sidebar = () => {
  const location = useLocation();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const { logout } = useAuth();
  const inMore = moreItems.some((i) => isNavActive(location.pathname, i.path));

  useEffect(() => {
    setIsMobileMenuOpen(false);
    setPlusOpen(false);
  }, [location.pathname]);
  useEffect(() => {
    if (!plusOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPlusOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [plusOpen]);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsMobileMenuOpen((v) => !v)}
        className="bd-focus bd-active fixed left-3 top-3 z-50 flex h-11 w-11 items-center justify-center rounded-2xl md:hidden"
        aria-label={isMobileMenuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
        aria-expanded={isMobileMenuOpen}
      >
        {isMobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
      </button>

      <aside
        className={cn(
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full',
          'fixed z-40 flex h-[100dvh] w-[124px] shrink-0 flex-col items-center transition-transform duration-300 max-md:bd-glass max-md:rounded-r-[32px] max-md:border-r md:static md:translate-x-0',
        )}
      >
        <Link to="/" className="bd-focus mt-5 flex flex-col items-center gap-1.5 rounded-3xl px-2 pb-1 max-md:mt-16" title="Tableau de bord">
          <span className="bd-glass flex h-[62px] w-[62px] items-center justify-center overflow-hidden rounded-[20px] border p-1">
            <img src={depotLogo} alt="" className="h-full w-full rounded-2xl object-contain" />
          </span>
          <span className="text-[13px] font-black tracking-wide text-bd-violet-strong">BÉBÉ-DÉPÔT</span>
        </Link>

        <nav aria-label="Navigation principale" className="bd-no-scrollbar mt-4 flex w-full flex-1 flex-col items-center gap-3 overflow-y-auto px-2 py-2">
          {mainItems.map((item) => (
            <NavLink key={item.path} item={item} active={isNavActive(location.pathname, item.path)} />
          ))}

          {/* Phone: the "+" sits right under the tiles and unfolds the other pages in place (accordion). */}
          <div className="flex w-full flex-col items-center md:hidden">
            <button
              type="button"
              onClick={() => setPlusOpen((v) => !v)}
              aria-expanded={plusOpen}
              aria-controls="bd-more-accordion"
              aria-label={plusOpen ? 'Masquer les autres pages' : 'Plus de pages'}
              className={cn('bd-focus bd-active flex h-14 w-14 items-center justify-center rounded-full transition duration-200 active:scale-95', inMore && 'ring-4 ring-bd-violet/25')}
            >
              <Plus className={cn('h-7 w-7 transition duration-300', plusOpen && 'rotate-45')} strokeWidth={2.6} aria-hidden />
            </button>
            <div id="bd-more-accordion" className={cn('grid w-full transition-[grid-template-rows,opacity] duration-300 ease-out', plusOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')} {...({ inert: plusOpen ? undefined : '' } as Record<string, string | undefined>)}>
              <div className="flex min-h-0 flex-col items-center gap-3 overflow-hidden pt-3">
                {moreItems.map((item) => (
                  <NavLink key={item.path} item={item} active={isNavActive(location.pathname, item.path)} />
                ))}
                <InstallAppButton variant="tile" />
                <button
                  type="button"
                  onClick={logout}
                  className="bd-focus bd-glass flex w-[84px] flex-col items-center justify-center gap-1 rounded-[22px] border px-1.5 pb-2 pt-2.5 text-center active:scale-95"
                >
                  <LogOut className="h-[26px] w-[26px] text-bd-danger" aria-hidden />
                  <span className="text-[12px] font-extrabold leading-tight text-bd-ink">Déconnexion</span>
                </button>
              </div>
            </div>
          </div>
        </nav>

        <div className="relative flex w-full justify-center pb-6 pt-2 max-md:hidden">
          <button
            type="button"
            onClick={() => setPlusOpen((v) => !v)}
            aria-expanded={plusOpen}
            aria-haspopup="menu"
            aria-label="Plus de pages"
            title="Plus"
            className={cn(
              'bd-focus bd-active flex h-16 w-16 items-center justify-center rounded-full transition duration-200 hover:scale-105 active:scale-95',
              inMore && 'ring-4 ring-bd-violet/25',
            )}
          >
            <Plus className={cn('h-8 w-8 transition duration-300', plusOpen && 'rotate-45')} strokeWidth={2.6} aria-hidden />
          </button>

          {plusOpen ? (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setPlusOpen(false)} aria-hidden />
              <div role="menu" className="bd-glass bd-glass-strong bd-anim-fade-up absolute bottom-6 left-[calc(100%-0.25rem)] z-50 w-64 rounded-[26px] border p-2">
                <p className="px-3 pb-1 pt-2 text-[11px] font-black uppercase tracking-[0.14em] text-bd-muted">Plus</p>
                {moreItems.map((item) => (
                  <MenuLink key={item.path} item={item} active={isNavActive(location.pathname, item.path)} onClick={() => setPlusOpen(false)} />
                ))}
                <div className="my-1.5 border-t border-bd-line/10" />
                <InstallAppButton />
                <button
                  type="button"
                  onClick={logout}
                  className="bd-focus flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-3 text-[14px] font-bold text-bd-ink transition hover:bg-white/50 dark:hover:bg-white/10"
                >
                  <LogOut className="h-5 w-5 text-bd-violet" aria-hidden />
                  <span>Déconnexion</span>
                </button>
              </div>
            </>
          ) : null}
        </div>
      </aside>

      {isMobileMenuOpen ? (
        <div className="fixed inset-0 z-30 bg-bd-ink/30 backdrop-blur-sm md:hidden" onClick={() => setIsMobileMenuOpen(false)} aria-hidden />
      ) : null}
    </>
  );
};

export default Sidebar;
