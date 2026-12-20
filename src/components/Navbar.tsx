import { useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  BookOpen,
  Globe,
  Heart,
  History,
  Menu,
  MessageSquare,
  Tag,
  X,
  Layers,
} from 'lucide-react';
import { useLanguage } from '@/context/language';
import { useFavorites } from '@/hooks/useFavorites';
import { routePath, type Route } from '@/lib/routes';
import { languageSearchForLocation } from '@/lib/languageStorage';

export type { Route } from '@/lib/routes';

export interface NavbarProps {
  route?: Route;
  navigate?: (route: Route) => void;
  /** العدد المحسوب مقابل العروض الموجودة فعلًا. إن غاب يُستخدم عدد الخطاف الخام. */
  savedCount?: number;
}

const translations = {
  ar: {
    brand: 'نبض',
    offers: 'العروض',
    favorites: 'المفضلة',
    guide: 'الدليل',
    aiModels: 'نماذج AI',
    sms: 'أرقام SMS',
    changelog: 'سجل المراجعات',
    savedDeals: 'عروض محفوظة',
    switchLang: 'EN — التبديل إلى الإنجليزية',
    openMenu: 'فتح القائمة الجانبية',
    closeMenu: 'إغلاق القائمة الجانبية',
    mainNav: 'التنقل الرئيسي',
    langButton: 'EN',
    navTitle: 'تنقّل في الموقع',
    savesNote: 'المحفوظات تخص هذا المتصفح فقط.',
    savedSummary: 'عروض محفوظة',
  },
  en: {
    brand: 'AMNABD Deals',
    offers: 'Offers',
    favorites: 'Favorites',
    guide: 'Guide',
    aiModels: 'AI Models',
    sms: 'SMS Numbers',
    changelog: 'Review History',
    savedDeals: 'saved deals',
    switchLang: 'ع — switch to Arabic',
    openMenu: 'Open side menu',
    closeMenu: 'Close side menu',
    mainNav: 'Main navigation',
    langButton: 'ع',
    navTitle: 'Browse the site',
    savesNote: 'Saved deals stay in this browser only.',
    savedSummary: 'saved deals',
  },
} as const;

type NavKey = 'offers' | 'favorites' | 'guide' | 'aiModels' | 'sms' | 'changelog';

interface NavItem {
  key: NavKey;
  icon: typeof Tag;
  routeTarget: Route;
  path: string;
}

const navItems: readonly NavItem[] = [
  { key: 'offers', icon: Tag, routeTarget: { name: 'home' }, path: '/' },
  {
    key: 'favorites',
    icon: Heart,
    routeTarget: { name: 'favorites' },
    path: '/favorites',
  },
  {
    key: 'guide',
    icon: BookOpen,
    routeTarget: { name: 'guide' },
    path: '/guide',
  },
  {
    key: 'aiModels',
    icon: Layers,
    routeTarget: { name: 'aiModelsDirectory' },
    path: '/free-ai-models-directory',
  },
  {
    key: 'sms',
    icon: MessageSquare,
    routeTarget: { name: 'smsSuppliersDirectory' },
    path: '/sms-suppliers-directory',
  },
  {
    key: 'changelog',
    icon: History,
    routeTarget: { name: 'changelog' },
    path: '/changelog',
  },
] as const;

const focusRing =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand';
const baseLink = `flex min-h-11 items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${focusRing}`;
const idleLink = 'text-stone-300 hover:bg-surface-raised hover:text-stone-100';
const activeLink = 'bg-surface-raised text-ink border border-line font-semibold';

function CountBadge({ count, label }: { count: number; label: string }) {
  if (count <= 0) return null;
  return (
    <span className="ms-1.5 inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full border border-emerald-500/25 bg-emerald-500/10 px-1.5 text-xs font-semibold tabular-nums text-emerald-400">
      {count}
      <span className="sr-only"> {label}</span>
    </span>
  );
}

export function Navbar({ route, navigate, savedCount }: NavbarProps) {
  const { lang, toggle: onLangToggle } = useLanguage();
  const { count: rawCount } = useFavorites();
  const count = savedCount ?? rawCount;

  const t = translations[lang] ?? translations.ar;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const languageQuery = languageSearchForLocation(
    '',
    lang,
    typeof window !== 'undefined' ? window.location.search : '',
  );
  const localizedPath = (path: string) =>
    `${path}${languageQuery ? `?${languageQuery}` : ''}`;

  const handleNavigate = (target: Route) => {
    if (navigate) {
      navigate(target);
    } else if (typeof window !== 'undefined') {
      window.location.href = localizedPath(routePath(target));
    }
  };

  // نقرة عادية = تنقل داخل التطبيق. Ctrl/Cmd/Shift/Alt أو الزر الأوسط = يتولاها المتصفح (تبويب جديد).
  const go = (e: MouseEvent<HTMLAnchorElement>, target: Route) => {
    const plainClick =
      e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
    if (!plainClick) return;
    e.preventDefault();
    handleNavigate(target);
    setMenuOpen(false);
  };

  // إغلاق القائمة عند الانتقال إلى مسار آخر
  useEffect(() => {
    setMenuOpen(false);
  }, [route?.name, route?.slug, route?.collectionKey]);

  // لوحة جانبية: حبس التركيز، Escape يُغلق ويُعيد التركيز إلى الزر، ومنع تمرير الخلفية.
  useEffect(() => {
    if (!menuOpen) return;
    const panel = panelRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMenuOpen(false);
        menuButtonRef.current?.focus();
        return;
      }
      if (e.key !== 'Tab' || !panel) return;
      const focusables = Array.from(
        panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'),
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen]);

  const isRouteActive = (target: Route): boolean => {
    if (!route) return false;
    if (target.name === 'home') {
      return route.name === 'home' || route.name === 'deal';
    }
    return route.name === target.name;
  };

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface/90 backdrop-blur-md">
      <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2 sm:px-6">
        <div className="flex min-w-0 items-center gap-1.5">
          {/* زر القائمة الجانبية: متاح في كل المقاسات */}
          <button
            type="button"
            ref={menuButtonRef}
            onClick={() => setMenuOpen((open) => !open)}
            className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-raised p-2 text-stone-300 transition-colors hover:bg-surface-overlay hover:text-stone-100 ${focusRing}`}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            aria-label={menuOpen ? t.closeMenu : t.openMenu}
          >
            {menuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
            {!menuOpen && count > 0 && (
              <span
                className="absolute end-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-400"
                aria-hidden="true"
              />
            )}
          </button>

          {/* الشعار التحريري النقي */}
          <a
            href={localizedPath('/')}
            onClick={(e) => go(e, { name: 'home' })}
            className={`group flex min-h-11 min-w-0 items-center gap-2.5 rounded-lg ${focusRing}`}
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line bg-surface-raised font-heading text-sm font-black text-stone-100 transition-colors group-hover:border-emerald-500/50 group-hover:text-emerald-400">
              {lang === 'ar' ? 'ن' : 'N'}
            </span>
            <span className="truncate font-heading text-xl font-black tracking-tight text-stone-100">
              {t.brand}
            </span>
          </a>
        </div>

        {/* التنقل الرئيسي (سطح المكتب) */}
        <nav
          aria-label={t.mainNav}
          className="hidden items-center gap-1 md:flex"
        >
          {navItems.map(({ routeTarget, key, icon: Icon, path }) => {
            const active = isRouteActive(routeTarget);
            return (
              <a
                key={key}
                href={localizedPath(path)}
                onClick={(e) => go(e, routeTarget)}
                aria-current={active ? 'page' : undefined}
                className={`${baseLink} ${active ? activeLink : idleLink}`}
              >
                {key !== 'offers' && (
                  <Icon className="h-4 w-4 shrink-0 text-stone-400" aria-hidden="true" />
                )}
                <span>{t[key]}</span>
                {key === 'favorites' && (
                  <CountBadge count={count} label={t.savedDeals} />
                )}
              </a>
            );
          })}
        </nav>

        {/* الإجراءات الجانبية */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onLangToggle}
            className={`flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface-raised px-2.5 py-1.5 text-sm font-medium text-stone-300 transition-colors hover:border-line-hover hover:text-stone-100 ${focusRing}`}
            aria-label={t.switchLang}
          >
            <Globe className="h-3.5 w-3.5 text-stone-400" aria-hidden="true" />
            <span>{t.langButton}</span>
          </button>
        </div>
      </div>

      {/* القائمة الجانبية */}
      {menuOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px]"
            onClick={() => setMenuOpen(false)}
            aria-hidden="true"
          />
          <div
            id="mobile-menu"
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={t.mainNav}
            className="fixed inset-y-0 start-0 z-50 flex w-[min(21rem,88vw)] flex-col border-e border-line bg-surface shadow-card-hover"
          >
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <p className="min-w-0 truncate text-sm font-semibold text-stone-200">
                {t.navTitle}
              </p>
              <button
                type="button"
                ref={closeButtonRef}
                onClick={() => setMenuOpen(false)}
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-raised text-stone-300 transition-colors hover:bg-surface-overlay hover:text-stone-100 ${focusRing}`}
                aria-label={t.closeMenu}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <nav aria-label={t.mainNav} className="flex-1 overflow-y-auto px-3 py-4">
              <ul className="flex flex-col gap-1">
                {navItems.map(({ routeTarget, key, icon: Icon, path }) => {
                  const active = isRouteActive(routeTarget);
                  return (
                    <li key={key}>
                      <a
                        href={localizedPath(path)}
                        onClick={(e) => go(e, routeTarget)}
                        aria-current={active ? 'page' : undefined}
                        className={`${baseLink} w-full gap-3 py-2.5 text-base ${
                          active ? activeLink : idleLink
                        }`}
                      >
                        <Icon
                          className={`h-5 w-5 shrink-0 ${
                            active ? 'text-emerald-400' : 'text-stone-400'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1">{t[key]}</span>
                        {key === 'favorites' && (
                          <CountBadge count={count} label={t.savedDeals} />
                        )}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <div className="border-t border-line px-4 py-4">
              <p className="text-xs text-stone-400">
                {lang === 'ar'
                  ? `${count.toLocaleString('ar-EG')} ${t.savedSummary}`
                  : `${count.toLocaleString('en-US')} ${t.savedSummary}`}
              </p>
              <p className="mt-1 text-xs text-stone-500">{t.savesNote}</p>
            </div>
          </div>
        </>
      )}
    </header>
  );
}

export default Navbar;
