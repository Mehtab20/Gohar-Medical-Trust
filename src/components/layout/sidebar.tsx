import { Link, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useIdentity } from "@/hooks/use-identity";
import { canViewModule } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { NAV_GROUPS, SETTINGS_ITEM } from "./nav-items";
import { ChevronLeft, ChevronRight, HeartPulse, ExternalLink } from "lucide-react";

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
  mobileOpen: boolean;
  onMobileClose: () => void;
}

export function Sidebar({ collapsed, onToggle, mobileOpen, onMobileClose }: SidebarProps) {
  const location = useLocation();
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const identity = useIdentity();

  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => canViewModule(identity, item.module)),
  })).filter((group) => group.items.length > 0);

  const showSettings = canViewModule(identity, SETTINGS_ITEM.module);

  const sidebarContent = (
    <div
      className={cn(
        "flex h-full flex-col bg-sidebar text-sidebar-foreground transition-all duration-300",
        collapsed ? "w-[72px]" : "w-64",
      )}
    >
      {/* Logo */}
      <div className={cn("flex h-16 items-center justify-between", collapsed ? "px-3" : "px-4")}>
        <Link to="/dashboard" className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-secondary shadow-lg shadow-black/20">
            <HeartPulse className="h-5 w-5 text-white" />
          </div>
          <AnimatePresence mode="wait">
            {!collapsed && (
              <motion.div
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -8 }}
                className="min-w-0 leading-tight"
              >
                <span className="block truncate text-sm font-bold tracking-tight">Gohar Medical</span>
                <span className="block truncate text-[10px] font-medium uppercase tracking-[0.16em] text-sidebar-muted">
                  Trust · HIMS
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </Link>
        {isDesktop && !collapsed && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggle}
            aria-label="Collapse sidebar"
            className="h-8 w-8 text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
        )}
      </div>

      <Separator className="bg-sidebar-border" />

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-2.5 pb-3" aria-label="Main navigation">
        {collapsed && isDesktop && (
          <div className="flex justify-center py-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggle}
              aria-label="Expand sidebar"
              className="h-8 w-8 text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        )}
        {!collapsed && <div className="h-2" />}
        {groups.map((group, groupIndex) => (
          <div key={group.label}>
            {!collapsed ? (
              <p className="sidebar-group-label">{group.label}</p>
            ) : (
              groupIndex > 0 && <Separator className="my-2 bg-sidebar-border" />
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const isActive =
                  location.pathname === item.href ||
                  (item.href !== "/admin" && location.pathname.startsWith(`${item.href}/`)) ||
                  (item.href === "/admin" &&
                    location.pathname.startsWith("/admin") &&
                    location.pathname !== "/admin/settings");
                return (
                  <Link
                    key={item.href}
                    to={item.href}
                    onClick={onMobileClose}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "sidebar-link group",
                      isActive && "active",
                      collapsed && "justify-center px-2",
                    )}
                    title={collapsed ? item.title : undefined}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    {!collapsed && <span className="truncate">{item.title}</span>}
                    {isActive && !collapsed && (
                      <span className="absolute inset-y-1.5 left-0 w-1 rounded-full bg-primary" aria-hidden="true" />
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom */}
      <div className="space-y-1 border-t border-sidebar-border p-2.5">
        <a
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className={cn("sidebar-link", collapsed && "justify-center px-2")}
          title={collapsed ? "Public website" : undefined}
        >
          <ExternalLink className="shrink-0" />
          {!collapsed && <span className="truncate">Public website</span>}
        </a>
        {showSettings && (
          <Link
            to={SETTINGS_ITEM.href}
            onClick={onMobileClose}
            className={cn(
              "sidebar-link",
              location.pathname === SETTINGS_ITEM.href && "active",
              collapsed && "justify-center px-2",
            )}
            title={collapsed ? "Settings" : undefined}
          >
            <span className="shrink-0">{SETTINGS_ITEM.icon}</span>
            {!collapsed && <span className="truncate">Settings</span>}
          </Link>
        )}
      </div>
    </div>
  );

  // Mobile: overlay drawer
  if (!isDesktop) {
    return (
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.5 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-black backdrop-blur-sm"
              onClick={onMobileClose}
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
              className="fixed inset-y-0 left-0 z-50 w-64 shadow-2xl"
              aria-label="Navigation menu"
            >
              {sidebarContent}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    );
  }

  // Desktop: persistent sidebar
  return <aside className="fixed inset-y-0 left-0 z-30 shadow-xl shadow-black/5">{sidebarContent}</aside>;
}
