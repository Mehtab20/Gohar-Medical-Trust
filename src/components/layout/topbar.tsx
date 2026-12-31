import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useIdentity } from "@/hooks/use-identity";
import { useAuth } from "@/hooks/use-auth";
import { useTheme } from "@/providers/theme-provider";
import { getInitials } from "@/lib/format";
import { ROLE_LABELS, type Role } from "@/lib/constants";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useQuery } from "@tanstack/react-query";
import { getUnreadCount } from "@/lib/api/notifications";
import { NAV_GROUPS, SETTINGS_ITEM } from "./nav-items";
import { CommandPalette } from "./command-palette";
import {
  Menu,
  Bell,
  Search,
  LogOut,
  Settings,
  Sun,
  Moon,
  ChevronDown,
  ChevronRight,
  ExternalLink,
} from "lucide-react";

interface TopbarProps {
  onMenuClick: () => void;
  className?: string;
}

function usePageTitle(pathname: string): string {
  if (pathname === SETTINGS_ITEM.href) return "Settings";
  const all = [...NAV_GROUPS.flatMap((g) => g.items), SETTINGS_ITEM];
  let best: { title: string; href: string } | undefined;
  for (const item of all) {
    if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
      if (!best || item.href.length > best.href.length) best = item;
    }
  }
  return best?.title ?? "Gohar Medical Trust";
}

export function Topbar({ onMenuClick, className }: TopbarProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const identity = useIdentity();
  const { signOut } = useAuth();
  const { theme, setTheme } = useTheme();
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const isMobile = useMediaQuery("(max-width: 768px)");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const pageTitle = usePageTitle(location.pathname);
  const isDark = theme === "dark";

  const unreadQuery = useQuery({
    queryKey: ["notifications", "unread-count"],
    queryFn: getUnreadCount,
    enabled: Boolean(identity),
    retry: false,
    refetchInterval: 60_000,
  });
  const unread = unreadQuery.data?.count ?? 0;

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const esc = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [menuOpen]);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const roleLabel = identity
    ? ROLE_LABELS[identity.roles[0] as Role] ?? identity.roles[0]?.replace(/_/g, " ") ?? "No role"
    : "";

  return (
    <header
      className={cn(
        "sticky top-0 z-20 flex h-16 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur-xl supports-[backdrop-filter]:bg-background/70 sm:px-6",
        className,
      )}
    >
      {/* Mobile menu button */}
      {!isDesktop && (
        <Button variant="ghost" size="icon" onClick={onMenuClick} className="shrink-0" aria-label="Open menu">
          <Menu className="h-5 w-5" />
        </Button>
      )}

      {/* Breadcrumb / page title */}
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
        <span className="hidden text-muted-foreground sm:inline">Gohar Medical Trust</span>
        <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground/60 sm:inline" />
        <span className="truncate font-semibold text-foreground">{pageTitle}</span>
      </nav>

      <div className="flex-1" />

      {/* Search trigger */}
      <button
        type="button"
        onClick={() => setPaletteOpen(true)}
        className="hidden h-9 w-56 items-center gap-2 rounded-lg border border-input bg-background/60 px-3 text-sm text-muted-foreground shadow-sm transition-colors hover:border-primary/30 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 md:flex"
        aria-label="Search pages"
      >
        <Search className="h-4 w-4 shrink-0" />
        <span className="flex-1 text-left">Search pages…</span>
        <kbd className="rounded border bg-muted px-1.5 py-0.5 text-[10px] font-medium">⌘K</kbd>
      </button>
      <Button
        variant="ghost"
        size="icon"
        className="md:hidden"
        aria-label="Search pages"
        onClick={() => setPaletteOpen(true)}
      >
        <Search className="h-5 w-5" />
      </Button>

      {/* Theme toggle */}
      <Button
        variant="ghost"
        size="icon"
        aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
        title={isDark ? "Light theme" : "Dark theme"}
        onClick={() => setTheme(isDark ? "light" : "dark")}
      >
        {isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
      </Button>

      {/* Notifications */}
      <Button
        variant="ghost"
        size="icon"
        className="relative"
        title={unread > 0 ? `${unread} unread notification(s)` : "Notifications"}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        onClick={() => navigate("/notifications")}
      >
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground ring-2 ring-background">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </Button>

      {/* User menu */}
      {identity && (
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className="flex items-center gap-2 rounded-xl border border-transparent px-1.5 py-1 transition-colors hover:border-border hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <Avatar className="h-8 w-8">
              <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
                {getInitials(identity.fullName)}
              </AvatarFallback>
            </Avatar>
            {!isMobile && (
              <div className="hidden flex-col items-start text-left leading-tight lg:flex">
                <span className="max-w-[140px] truncate text-sm font-medium">{identity.fullName}</span>
                <span className="max-w-[140px] truncate text-xs text-muted-foreground">{roleLabel}</span>
              </div>
            )}
            <ChevronDown
              className={cn("hidden h-3.5 w-3.5 text-muted-foreground transition-transform lg:block", menuOpen && "rotate-180")}
            />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full z-50 mt-2 w-64 origin-top-right animate-scale-in overflow-hidden rounded-2xl border bg-popover shadow-pop"
            >
              <div className="border-b px-4 py-3">
                <p className="truncate text-sm font-semibold">{identity.fullName}</p>
                <p className="truncate text-xs text-muted-foreground">{identity.email}</p>
                <p className="mt-1.5 inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium capitalize text-primary">
                  {roleLabel}
                </p>
              </div>
              <div className="p-1.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => navigate("/notifications")}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <Bell className="h-4 w-4" /> Notifications
                  {unread > 0 && (
                    <span className="ml-auto rounded-full bg-destructive/10 px-1.5 text-[11px] font-semibold text-destructive">
                      {unread}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => navigate("/admin/settings")}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <Settings className="h-4 w-4" /> Settings
                </button>
                <a
                  href="/"
                  target="_blank"
                  rel="noopener noreferrer"
                  role="menuitem"
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <ExternalLink className="h-4 w-4" /> Public website
                </a>
              </div>
              <div className="border-t p-1.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={async () => {
                    setMenuOpen(false);
                    await signOut();
                    navigate("/auth", { replace: true });
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10"
                >
                  <LogOut className="h-4 w-4" /> Sign out
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </header>
  );
}
