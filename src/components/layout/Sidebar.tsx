// src/components/layout/Sidebar.tsx
'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useSession, signOut } from 'next-auth/react';
import { usePathname } from 'next/navigation';
import ThemeSwitch, { ThemeCycleButton } from '@/components/ThemeSwitch';
import { useState, useEffect, useCallback } from 'react';
import { 
  List, X, Briefcase, CalendarCheck, ShieldLock, Speedometer2, 
  BoxArrowRight, BoxArrowInRight, HddNetwork, Magic, Palette,
  LayoutSidebarInset,
  ChevronDown, ChevronUp,
  BarChartFill, GraphUpArrow, Robot, FileEarmarkText, PieChartFill, Search, Google, GeoAlt, ShieldCheck, Book, Key, ChatDots, Lightbulb, Fingerprint, Bullseye, CalendarWeek, Bell
} from 'react-bootstrap-icons';
import { HANDBOOK_FILENAME, HANDBOOK_PATH } from '@/lib/handbook';
import { roleLabel } from '@/lib/ui-labels';
import { Avatar } from '@/components/ui/AvatarStack';
import FontSizeControl from '@/components/FontSizeControl';
import { brandInitials, type ThemeBrand } from '@/lib/theme';
import { logoDarkClasses } from '@/lib/mandant-logo';
import ProjectActions from '@/components/layout/ProjectActions';

// ═══════════════════════════════════════════════════════
// KONFIGURATION
// ═══════════════════════════════════════════════════════

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  visible?: boolean;
}

// Wir lagern die Sektionen aus, damit sie übersichtlich an einem Ort sind
const DASHBOARD_SECTIONS = [
  { id: 'section-kpis',         label: 'Traffic & Reichweite',  icon: <BarChartFill size={14} /> },
  { id: 'section-abschluesse',  label: 'Abschlüsse & Anfragen', icon: <Bullseye size={14} /> },
  { id: 'section-verlauf',      label: 'Verlauf & Analyse',     icon: <GraphUpArrow size={14} /> },
  { id: 'section-tagesmuster',  label: 'Wann kommen Besucher?', icon: <CalendarWeek size={14} /> },
  { id: 'section-local-seo',    label: 'Lokale Sichtbarkeit',   icon: <GeoAlt size={14} /> },
  { id: 'section-google-genai', label: 'Google GenAI Sichtbarkeit', icon: <Google size={14} /> },
  { id: 'section-ki-traffic',   label: 'KI-Traffic',            icon: <Robot size={14} /> },
  { id: 'section-top-queries',  label: 'Top Suchanfragen',      icon: <Search size={14} /> },
  { id: 'section-landingpages', label: 'Top Landingpages',      icon: <FileEarmarkText size={14} /> },
  { id: 'section-zugriffe',     label: 'Zugriffe nach Quelle',  icon: <PieChartFill size={14} /> },
  { id: 'section-google-ads',   label: 'Google Ads Performance', icon: <Google size={14} /> },
  { id: 'section-charlotte',    label: 'Fragen an den Chatbot', icon: <ChatDots size={14} /> },
  { id: 'section-fragen-kreislauf', label: 'Kundenfragen',     icon: <Lightbulb size={14} /> },
  { id: 'section-semrush',      label: 'Semrush Keywords',      icon: <Search size={14} /> },
];

export default function Sidebar({ brand = {} }: { brand?: ThemeBrand }) {
  const { data: session, status } = useSession();
  const pathname = usePathname();

  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [dashboardSubmenuOpen, setDashboardSubmenuOpen] = useState(true);
  const [activeSection, setActiveSection] = useState<string>('');
  const [isCheckingMaintenance, setIsCheckingMaintenance] = useState(true);
  const [isInMaintenance, setIsInMaintenance] = useState(false);
  const [kiToolEnabled, setKiToolEnabled] = useState(true);
  const [hasLandingpages, setHasLandingpages] = useState(false);
  const [isCheckingLandingpages, setIsCheckingLandingpages] = useState(true);
  // Konto → Design gibt es nur, wenn der Superadmin Vorlagen für Kunden freigegeben hat.
  const [hasDesignChoice, setHasDesignChoice] = useState(false);

  // Sektions-IDs, die tatsächlich im DOM existieren. Startet leer, damit nie ein
  // Abschnitt aufblitzt, den das Projekt gar nicht hat (z. B. Semrush).
  const [availableSectionIds, setAvailableSectionIds] = useState<string[]>([]);

  const isAdmin = session?.user?.role === 'ADMIN' || session?.user?.role === 'SUPERADMIN';
  const isSuperAdmin = session?.user?.role === 'SUPERADMIN';
  const isUser = session?.user?.role === 'BENUTZER';

  // ═══════════════════════════════════════════════════════
  // DASHBOARD SEKTIONEN – Untermenü für Projekt-Dashboard
  // ═══════════════════════════════════════════════════════

  // Öffentliche Demo: Abschnitte und Kontakt auch ohne Anmeldung zeigen.
  const isDemoPage = pathname === '/demo-anwalt';

  // Dashboard-Seite erkennen: Admin über /projekt/[id], User über / oder /dashboard/[id]
  const isDashboardPage = isDemoPage || pathname.startsWith('/projekt/') || 
    (pathname.startsWith('/dashboard/') && pathname !== '/dashboard/freigabe') ||
    (session?.user?.role === 'BENUTZER' && pathname === '/');

  // Geöffnetes Projekt für Drucken und Teilen (Kunden landen ebenfalls auf /projekt/[id]).
  const openProjectId = pathname.match(/^\/(?:projekt|dashboard)\/([0-9a-f-]{36})(?:\/|$)/i)?.[1] ?? null;

  // Scroll-Spy: Beobachte welche Sektion gerade sichtbar ist & prüfe auf Existenz
  useEffect(() => {
    if (!isDashboardPage) return;
    if (typeof IntersectionObserver === 'undefined') return;

    let observer: IntersectionObserver | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastKey = '';

    // Prüft, welche Sektionen im DOM sind, und beobachtet sie für den Scroll-Spy.
    // Läuft erneut, wenn das Dashboard nachlädt (MutationObserver).
    const scan = () => {
      const foundIds = DASHBOARD_SECTIONS
        .map(sec => sec.id)
        .filter(id => document.getElementById(id) !== null);
      const key = foundIds.join(',');
      if (key === lastKey) return;
      lastKey = key;
      setAvailableSectionIds(foundIds);

      observer?.disconnect();
      try {
        observer = new IntersectionObserver(
          (entries) => {
            const visible = entries
              .filter(e => e.isIntersecting)
              .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
            if (visible.length > 0) {
              setActiveSection(visible[0].target.id);
            }
          },
          { rootMargin: '-80px 0px -50% 0px', threshold: 0.1 }
        );
        foundIds.forEach((id) => {
          const el = document.getElementById(id);
          if (el && observer) observer.observe(el);
        });
      } catch {
        // Silent fail – Sektionen noch nicht im DOM
      }
    };

    // Gedrosselt statt entprellt: Laufende Diagramm-Animationen verzögern den Check nicht.
    const schedule = () => {
      if (timer) return;
      timer = setTimeout(() => { timer = null; scan(); }, 250);
    };
    schedule();
    const mutations = new MutationObserver(schedule);
    mutations.observe(document.body, { childList: true, subtree: true });

    return () => {
      if (timer) clearTimeout(timer);
      mutations.disconnect();
      observer?.disconnect();
    };
  }, [isDashboardPage, pathname]);

  // Smooth Scroll zu einer Sektion
  const scrollToSection = useCallback((sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveSection(sectionId);
    }
  }, []);

  // ═══════════════════════════════════════════════════════
  // LOGO-KONFIGURATION (DATEITAUSCH)
  // ═══════════════════════════════════════════════════════
  // Reihenfolge: Mandanten-Logo (White Label), dann Logo und Name aus Admin → Design, sonst DataPeak.
  const tenantLogo = session?.user?.logo_url || null;
  // Im Dunkelmodus: eigene Datei, weiß eingefärbt oder auf heller Fläche (Admin → Logos).
  const tenantLogoDark = session?.user?.logo_url_dark || null;
  const tenantLogoClasses = logoDarkClasses({ darkUrl: tenantLogoDark, darkMode: session?.user?.logo_dark_mode ?? 'original' });
  const brandName = brand.name || 'DataPeak';
  const brandLogo = brand.logoUrl || null;

  // ═══════════════════════════════════════════════════════
  // EFFEKTE
  // ═══════════════════════════════════════════════════════

  useEffect(() => {
    const checkMaintenanceStatus = async () => {
      if (status !== 'authenticated' || !session?.user) { setIsCheckingMaintenance(false); setIsInMaintenance(false); return; }
      if (session.user.role === 'SUPERADMIN') { setIsCheckingMaintenance(false); setIsInMaintenance(false); return; }
      try {
        const res = await fetch('/api/admin/maintenance?checkSelf=true');
        const data = await res.json();
        setIsInMaintenance(data.isInMaintenance === true);
      } catch { setIsInMaintenance(false); } finally { setIsCheckingMaintenance(false); }
    };
    if (status !== 'loading') checkMaintenanceStatus();
  }, [session, status]);

  useEffect(() => {
    const checkKiToolStatus = async () => {
      if (status !== 'authenticated' || !session?.user) { setKiToolEnabled(true); return; }
      if (session.user.role === 'SUPERADMIN') { setKiToolEnabled(true); return; }
      try {
        const res = await fetch('/api/admin/ki-tool-settings?checkSelf=true');
        const data = await res.json();
        setKiToolEnabled(data.kiToolEnabled !== false);
      } catch { setKiToolEnabled(true); }
    };
    if (status !== 'loading') checkKiToolStatus();
  }, [session, status]);

  useEffect(() => {
    const checkLandingpages = async () => {
      if (status !== 'authenticated' || !session?.user) { setIsCheckingLandingpages(false); setHasLandingpages(false); return; }
      if (session.user.role === 'ADMIN' || session.user.role === 'SUPERADMIN') { setIsCheckingLandingpages(false); setHasLandingpages(true); return; }
      try {
        const res = await fetch('/api/users/has-landingpages');
        const data = await res.json();
        setHasLandingpages(data.hasLandingpages === true);
      } catch { setHasLandingpages(false); } finally { setIsCheckingLandingpages(false); }
    };
    if (status !== 'loading') checkLandingpages();
  }, [session, status]);

  useEffect(() => {
    // Für andere Rollen bleibt der Eintrag über isUser ausgeblendet.
    if (status !== 'authenticated' || session?.user?.role !== 'BENUTZER') return;
    let cancelled = false;
    fetch('/api/account/design')
      .then((res) => res.json())
      .then((data) => { if (!cancelled) setHasDesignChoice(data.available === true); })
      .catch(() => { if (!cancelled) setHasDesignChoice(false); });
    return () => { cancelled = true; };
  }, [session?.user?.role, status]);

  if (pathname === '/login' || pathname.startsWith('/login/') || isInMaintenance) return null;
  if (isCheckingMaintenance && status === 'authenticated' && session?.user?.role !== 'SUPERADMIN') return null;

  const handleLinkClick = () => setIsMobileMenuOpen(false);
  const shouldShowKiTool = isAdmin && kiToolEnabled;
  const shouldShowRedaktionsplanForUser = isUser && hasLandingpages && !isCheckingLandingpages;

  const mainNavItems: NavItem[] = [
    { href: '/', label: 'Projekte', icon: <Briefcase size={16} />, visible: isAdmin },
    { href: '/', label: 'Dashboard', icon: <Speedometer2 size={16} />, visible: isUser },
    { href: '/admin/redaktionsplan', label: 'Redaktionspläne', icon: <CalendarCheck size={16} />, visible: isAdmin },
    { href: '/dashboard/freigabe', label: 'Redaktionsplan', icon: <CalendarCheck size={16} />, visible: shouldShowRedaktionsplanForUser },
    { href: '/admin/ki-tool', label: 'Content Studio', icon: <Magic size={16} />, visible: shouldShowKiTool },
    { href: '/konto/design', label: 'Design', icon: <Palette size={16} />, visible: isUser && hasDesignChoice },
    { href: '/konto/benachrichtigungen', label: 'Benachrichtigungen', icon: <Bell size={16} />, visible: isUser && !session?.user?.is_demo },
    { href: '/konto/zwei-faktor', label: 'Zwei-Faktor-Anmeldung', icon: <ShieldCheck size={16} />, visible: isAdmin || isUser },
    { href: '/konto/passkeys', label: 'Passkeys', icon: <Fingerprint size={16} />, visible: isAdmin || isUser },
    { href: '/konto/passwort', label: 'Passwort ändern', icon: <Key size={16} />, visible: isAdmin || isUser },
  ];

  const adminNavItems: NavItem[] = [
    { href: '/admin', label: 'Admin-Bereich', icon: <ShieldLock size={16} />, visible: isAdmin },
    { href: '/admin/system', label: 'System', icon: <HddNetwork size={16} />, visible: isSuperAdmin },
    { href: '/admin/design', label: 'Design', icon: <Palette size={16} />, visible: isSuperAdmin },
  ];

  const isActive = (href: string): boolean => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(href + '/');
  };

  const visibleSections = DASHBOARD_SECTIONS.filter(section => availableSectionIds.includes(section.id));
  const userLabel = session?.user?.name ?? session?.user?.email ?? '';

  const showHandbook = isAdmin || isUser || isDemoPage;
  const hasMainNav = showHandbook || mainNavItems.some(item => item.visible !== false);

  // Handbuch als PDF-Download, für Kunden, Admins und in der Demo.
  const renderHandbookLink = (collapsed: boolean) => showHandbook && (
    <a
      href={HANDBOOK_PATH}
      download={HANDBOOK_FILENAME}
      title={collapsed ? 'Handbuch (PDF)' : 'Handbuch als PDF herunterladen'}
      className={`flex h-9 items-center gap-2.5 rounded-lg px-3 text-14 font-medium text-secondary transition-colors duration-150 ease-out hover:bg-fill ${collapsed ? 'md:justify-center md:px-0' : ''}`}
    >
      <span className="flex h-4 w-4 flex-shrink-0 items-center justify-center text-accent"><Book size={16} /></span>
      <span className={collapsed ? 'md:sr-only' : 'truncate'}>Handbuch (PDF)</span>
    </a>
  );

  const renderDemoContact = () => (
    <div className="mx-1 mt-4 rounded-lg bg-fill px-3 py-2.5 text-12 leading-[1.45] text-muted">
      Fragen zur Demo?{' '}
      <a href="mailto:michael@datapeak.at" className="font-medium text-accent hover:underline">
        michael@datapeak.at
      </a>
    </div>
  );

  const groupTitle = (label: string) => (
    <div className="px-3 pt-4 pb-1.5 text-12 font-semibold text-muted">{label}</div>
  );

  const renderNavLink = (item: NavItem, index: number, collapsed: boolean) => {
    if (item.visible === false) return null;
    const active = isActive(item.href);
    return (
      <Link
        key={`${item.href}-${index}`}
        href={item.href}
        onClick={handleLinkClick}
        aria-current={active ? 'page' : undefined}
        title={collapsed ? item.label : undefined}
        className={`group flex h-9 items-center gap-2.5 rounded-lg px-3 text-14 transition-colors duration-150 ease-out
          ${collapsed ? 'md:justify-center md:px-0' : ''}
          ${active
            ? 'bg-accent-solid font-semibold text-white'
            : 'font-medium text-secondary hover:bg-fill'
          }`}
      >
        <span className={`flex h-4 w-4 flex-shrink-0 items-center justify-center ${active ? 'text-white' : 'text-accent'}`}>
          {item.icon}
        </span>
        <span className={collapsed ? 'md:sr-only' : 'truncate'}>{item.label}</span>
      </Link>
    );
  };

  const renderSections = (onSelect?: () => void) => (
    <div className="mt-1">
      <button
        type="button"
        onClick={() => setDashboardSubmenuOpen(!dashboardSubmenuOpen)}
        aria-expanded={dashboardSubmenuOpen}
        className="flex w-full items-center justify-between rounded-lg px-3 pt-4 pb-1.5 text-12 font-semibold text-muted hover:text-heading"
      >
        <span>Abschnitte</span>
        {dashboardSubmenuOpen ? <ChevronUp size={11} aria-hidden="true" /> : <ChevronDown size={11} aria-hidden="true" />}
      </button>
      {dashboardSubmenuOpen && (
        <div className="space-y-0.5">
          {visibleSections.map(({ id, label, icon }) => {
            const isActiveSection = activeSection === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => { scrollToSection(id); onSelect?.(); }}
                aria-current={isActiveSection ? 'location' : undefined}
                className={`flex h-8 w-full items-center gap-2.5 rounded-lg px-3 text-left text-13 transition-colors duration-150 ease-out
                  ${isActiveSection ? 'bg-accent-tint font-semibold text-accent' : 'font-medium text-muted hover:bg-fill hover:text-heading'}`}
              >
                <span className="flex-shrink-0 text-accent" aria-hidden="true">{icon}</span>
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const renderBrand = (collapsed: boolean) => (
    <Link href="/" onClick={handleLinkClick} className="flex min-w-0 items-center gap-2.5" aria-label="Zur Startseite">
      {tenantLogo ? (
        <span className={`block ${tenantLogoClasses.frame}`}>
          <span className={`relative block h-[26px] ${collapsed ? 'w-[26px]' : 'w-[150px]'}`}>
            <Image src={tenantLogo} alt="Logo" fill priority className={`object-contain object-left ${tenantLogoClasses.image}`} sizes="150px" />
            {tenantLogoDark && (
              // Beliebige https-Adresse aus Admin → Logos; next/image bräuchte jede Domain in der Konfiguration.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={tenantLogoDark} alt="" className="absolute inset-0 hidden h-full w-full object-contain object-left dark:block" />
            )}
          </span>
        </span>
      ) : (
        <>
          {brandLogo ? (
            // Beliebige https-Adresse aus Admin → Design; next/image bräuchte jede Domain in der Konfiguration.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={brandLogo} alt="" className="h-[26px] w-[26px] flex-shrink-0 rounded-[7px] object-contain" />
          ) : (
            <span className="flex h-[26px] w-[26px] flex-shrink-0 items-center justify-center rounded-[7px] bg-accent-solid text-12 font-bold text-white">
              {brand.name ? brandInitials(brand.name) : 'DP'}
            </span>
          )}
          <span className={collapsed ? 'sr-only' : 'truncate text-16 font-semibold text-heading'}>{brandName}</span>
        </>
      )}
    </Link>
  );

  const iconButton = 'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg transition-colors duration-150 ease-out hover:bg-fill';

  // ═══════════════════════════════════════════════════════
  // DESKTOP SIDEBAR
  // ═══════════════════════════════════════════════════════

  const renderDesktopSidebar = () => (
    <aside
      data-sidebar
      data-sidebar-theme
      aria-label="Hauptnavigation"
      className={`sticky top-0 hidden h-screen flex-shrink-0 flex-col border-r border-border bg-sidebar transition-[width] duration-200 ease-out md:flex print:hidden
        ${isCollapsed ? 'w-[64px]' : 'w-[232px]'}`}
    >
      <div className={`flex h-14 flex-shrink-0 items-center gap-2 px-4 ${isCollapsed ? 'flex-col justify-center gap-1 px-2 h-auto py-3' : 'justify-between'}`}>
        {renderBrand(isCollapsed)}
        <button
          type="button"
          onClick={() => setIsCollapsed(!isCollapsed)}
          aria-label={isCollapsed ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'}
          aria-expanded={!isCollapsed}
          className={`${iconButton} text-muted`}
        >
          <LayoutSidebarInset size={16} aria-hidden="true" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 pb-3 scrollbar-thin">
        {!isCollapsed && hasMainNav && groupTitle('Verwaltung')}
        <div className="space-y-0.5">{mainNavItems.map((item, i) => renderNavLink(item, i, isCollapsed))}{renderHandbookLink(isCollapsed)}</div>

        {isDashboardPage && !isCollapsed && visibleSections.length > 0 && renderSections()}
        {isDemoPage && !isCollapsed && renderDemoContact()}

        {adminNavItems.some(item => item.visible !== false) && (
          <>
            {isCollapsed ? <div className="mx-3 my-3 h-px bg-border-subtle" /> : groupTitle('Administration')}
            <div className="space-y-0.5">{adminNavItems.map((item, i) => renderNavLink(item, i, isCollapsed))}</div>
          </>
        )}
      </nav>

      {((openProjectId && status === 'authenticated') || isDemoPage) && (
        <div className={`flex-shrink-0 border-t border-border py-1.5 px-2`}>
          <ProjectActions projectId={isDemoPage ? null : openProjectId} collapsed={isCollapsed} />
        </div>
      )}

      {!isCollapsed && (
        <div className="flex-shrink-0 border-t border-border px-3 py-1.5">
          <FontSizeControl />
          <div className="flex items-center justify-between gap-2 py-1">
            <span className="text-13 font-medium text-muted">Darstellung</span>
            <ThemeSwitch />
          </div>
        </div>
      )}

      <div className={`flex flex-shrink-0 items-center gap-2.5 border-t border-border px-3 py-3 ${isCollapsed ? 'flex-col' : ''}`}>
        {status === 'authenticated' && session?.user ? (
          <>
            <Avatar email={session.user.email || userLabel} size={30} />
            {!isCollapsed && (
              <div className="min-w-0 flex-1">
                <div className="truncate text-14 font-semibold text-heading">{userLabel}</div>
                <div className="truncate text-12 text-muted">{roleLabel(session.user.role)}</div>
              </div>
            )}
            {isCollapsed && <ThemeCycleButton className={`${iconButton} text-muted hover:text-heading`} />}
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: '/login' })}
              aria-label="Abmelden"
              title="Abmelden"
              className={`${iconButton} text-danger`}
            >
              <BoxArrowRight size={16} aria-hidden="true" />
            </button>
          </>
        ) : (
          <>
            <Link href="/login" className="flex h-9 flex-1 items-center gap-2.5 rounded-lg px-3 text-14 font-medium text-accent hover:bg-fill">
              <BoxArrowInRight size={16} aria-hidden="true" />
              {!isCollapsed && <span>Anmelden</span>}
            </Link>
            {isCollapsed && <ThemeCycleButton className={`${iconButton} text-muted hover:text-heading`} />}
          </>
        )}
      </div>
    </aside>
  );

  // ═══════════════════════════════════════════════════════
  // MOBILE HEADER
  // ═══════════════════════════════════════════════════════

  const renderMobileHeader = () => (
    <header data-sidebar-theme className="relative border-b border-border bg-sidebar md:hidden print:hidden">
      <div className="flex h-14 items-center justify-between px-4">
        {renderBrand(false)}
        <div className="flex items-center gap-1">
          <ThemeCycleButton className={`${iconButton} text-muted`} iconSize={18} />
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            aria-label={isMobileMenuOpen ? 'Menü schließen' : 'Menü öffnen'}
            aria-expanded={isMobileMenuOpen}
            aria-controls="mobile-navigation"
            className={`${iconButton} text-heading`}
          >
            {isMobileMenuOpen ? <X size={22} aria-hidden="true" /> : <List size={22} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-[var(--dp-surface-overlay)] md:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}
      {isMobileMenuOpen && (status === 'authenticated' || isDemoPage) && (
        <nav
          id="mobile-navigation"
          aria-label="Hauptnavigation"
          className="absolute left-0 top-full z-50 max-h-[80vh] w-full overflow-y-auto border-b border-border bg-sidebar px-3 pb-4"
        >
          {hasMainNav && groupTitle('Verwaltung')}
          <div className="space-y-0.5">{mainNavItems.map((item, i) => renderNavLink(item, i, false))}{renderHandbookLink(false)}</div>

          {isDashboardPage && visibleSections.length > 0 && renderSections(() => setIsMobileMenuOpen(false))}
          {isDemoPage && renderDemoContact()}

          {adminNavItems.some(item => item.visible !== false) && (
            <>
              {groupTitle('Administration')}
              <div className="space-y-0.5">{adminNavItems.map((item, i) => renderNavLink(item, i, false))}</div>
            </>
          )}

          {(openProjectId || isDemoPage) && (
            <div className="mt-3 border-t border-border pt-1.5">
              <ProjectActions projectId={isDemoPage ? null : openProjectId} />
            </div>
          )}

          <div className={`${openProjectId || isDemoPage ? 'mt-1.5' : 'mt-3'} border-t border-border pt-1.5`}>
            <FontSizeControl />
            <div className="flex items-center justify-between gap-2 py-1">
              <span className="text-13 font-medium text-muted">Darstellung</span>
              <ThemeSwitch />
            </div>
          </div>

          {status === 'authenticated' ? (
          <div className="mt-1.5 flex items-center gap-2.5 border-t border-border pt-3">
            <Avatar email={session?.user?.email || userLabel} size={30} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-14 font-semibold text-heading">{userLabel}</div>
              <div className="truncate text-12 text-muted">{roleLabel(session?.user?.role)}</div>
            </div>
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: '/login' })}
              className="flex h-9 items-center gap-2 rounded-lg px-3 text-14 font-medium text-danger hover:bg-fill"
            >
              <BoxArrowRight size={16} aria-hidden="true" /> Abmelden
            </button>
          </div>
          ) : (
            <Link
              href="/login"
              onClick={handleLinkClick}
              className="mt-1.5 flex h-9 items-center gap-2.5 border-t border-border px-3 pt-3 text-14 font-medium text-accent"
            >
              <BoxArrowInRight size={16} aria-hidden="true" /> Anmelden
            </Link>
          )}
        </nav>
      )}
    </header>
  );

  return (
    <>
      {renderDesktopSidebar()}
      {renderMobileHeader()}
    </>
  );
}
