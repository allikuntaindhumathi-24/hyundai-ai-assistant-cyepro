import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  BookOpen,
  CarFront,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  PanelLeftClose,
  PanelLeftOpen,
  User,
  X,
} from "lucide-react";
import ApiStatusPill from "../common/ApiStatusPill";
import BrandMark from "../common/BrandMark";

const NAV_LINKS = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/showroom", label: "Showroom", icon: CarFront },
  { to: "/vault", label: "Brochure Vault", icon: BookOpen },
  { to: "/studio", label: "AI Studio", icon: MessageSquareText },
];

function getPageTitle(pathname) {
  if (pathname.startsWith("/studio")) return "AI Studio";
  if (pathname.startsWith("/vault")) return "Brochure Vault";
  if (pathname.startsWith("/showroom")) return "Showroom";
  return "Dashboard";
}

export default function TopNavShell({
  user,
  healthState,
  onRetryHealth,
  onLogout,
  loggingOut,
  children,
}) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMobileDrawerOpen(false);
  }, [location.pathname]);

  const isRouteActive = (item, navIsActive) => {
    if (item.to === "/") {
      return location.pathname === "/" || location.pathname === "/dashboard";
    }
    if (item.to === "/studio") {
      return location.pathname.startsWith("/studio");
    }
    return navIsActive;
  };

  const currentPageTitle = getPageTitle(location.pathname);

  const renderNavItems = (collapsed = false, onNavigate = undefined) => (
    <nav className="flex-1 space-y-1.5 px-3 py-4" aria-label="Primary navigation">
      {NAV_LINKS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            title={collapsed ? item.label : undefined}
            onClick={onNavigate}
            className={({ isActive }) => {
              const active = isRouteActive(item, isActive);
              return `group relative flex items-center ${
                collapsed ? "justify-center px-2.5 py-2.5" : "gap-3 px-3.5 py-2.5"
              } rounded-xl text-sm font-semibold transition-all ${
                active
                  ? "bg-[#2563EB] text-white shadow-sm shadow-[#2563EB]/25"
                  : "text-[#9CA3AF] hover:bg-[#181B23] hover:text-white"
              }`;
            }}
          >
            {({ isActive }) => {
              const active = isRouteActive(item, isActive);
              return (
                <>
                  {active && !collapsed && (
                    <span
                      aria-hidden="true"
                      className="absolute top-2 bottom-2 left-1 w-1 rounded-full bg-[#F97316]"
                    />
                  )}
                  <Icon
                    className={`h-4 w-4 shrink-0 transition-colors ${
                      active
                        ? "text-white"
                        : "text-[#9CA3AF] group-hover:text-[#60A5FA]"
                    }`}
                  />
                  {!collapsed && (
                    <span className="truncate whitespace-nowrap">{item.label}</span>
                  )}
                  {active && collapsed && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[#F97316]"
                    />
                  )}
                </>
              );
            }}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#F3F4F6] text-[#111827]">
      {/* Permanent Desktop / Tablet Left Sidebar */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-[#262B38] bg-[#0F1117] text-white transition-[width] duration-200 md:sticky md:top-0 md:flex md:h-screen ${
          sidebarCollapsed ? "w-20" : "w-60 lg:w-64"
        }`}
      >
        <div
          className={`flex h-16 items-center border-b border-[#262B38] ${
            sidebarCollapsed ? "justify-center px-2" : "justify-between px-4"
          }`}
        >
          <NavLink
            to="/"
            className="min-w-0 focus:outline-none"
            aria-label="Hyundai Copilot home"
          >
            <BrandMark compact iconOnly={sidebarCollapsed} />
          </NavLink>

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="rounded-lg p-1.5 text-[#9CA3AF] transition-colors hover:bg-[#181B23] hover:text-white"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {renderNavItems(sidebarCollapsed)}

        <div className="border-t border-[#262B38] p-3">
          {sidebarCollapsed ? (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="flex w-full items-center justify-center rounded-xl border border-[#262B38] bg-[#181B23] p-2.5 text-[#9CA3AF] transition-colors hover:border-[#2563EB]/50 hover:text-white"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          ) : (
            <div className="rounded-xl border border-[#262B38] bg-[#181B23] px-3 py-2.5">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#F97316]" />
                <span className="font-mono text-[10px] font-semibold tracking-wider text-[#D1D5DB] uppercase">
                  Knowledge Workspace
                </span>
              </div>
              <p className="mt-1 truncate text-[11px] text-[#9CA3AF]">
                Grounded Brochure RAG
              </p>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer Navigation */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-[#0F1117]/70 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[82vw] flex-col border-r border-[#262B38] bg-[#0F1117] text-white shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-[#262B38] px-4">
              <NavLink
                to="/"
                onClick={() => setMobileDrawerOpen(false)}
                className="focus:outline-none"
              >
                <BrandMark compact />
              </NavLink>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-[#181B23] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {renderNavItems(false, () => setMobileDrawerOpen(false))}

            <div className="space-y-3 border-t border-[#262B38] bg-[#181B23] p-4">
              {user && (
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">
                    {user.full_name}
                  </p>
                  <p className="truncate text-[11px] text-[#9CA3AF]">
                    {user.email}
                  </p>
                </div>
              )}

              <ApiStatusPill
                healthState={healthState}
                onRetry={onRetryHealth}
                surface="dark"
              />

              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  onLogout();
                }}
                disabled={loggingOut}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#262B38] bg-[#0F1117] px-3 py-2 text-xs font-semibold text-[#FCA5A5] hover:bg-[#EF4444]/10 disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                {loggingOut ? "Signing out..." : "Sign out"}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Right Main Column: Compact Utility Top Header + Full-Width Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-md">
          <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                className="inline-flex items-center justify-center rounded-xl border border-[#E5E7EB] bg-white p-1.5 text-[#111827] hover:bg-[#F3F4F6] md:hidden"
                aria-label="Open navigation menu"
                aria-expanded={mobileDrawerOpen}
              >
                <Menu className="h-5 w-5" />
              </button>

              <div className="flex items-center gap-2 min-w-0">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#F97316]" />
                <h1 className="truncate font-display text-sm font-bold text-[#111827] sm:text-base">
                  {currentPageTitle}
                </h1>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
              <div className="hidden sm:block">
                <ApiStatusPill
                  healthState={healthState}
                  onRetry={onRetryHealth}
                  surface="light"
                />
              </div>

              {user && (
                <div className="hidden items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-1.5 md:flex">
                  <User className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
                  <span className="max-w-36 truncate text-xs font-semibold text-[#111827]">
                    {user.full_name}
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={onLogout}
                disabled={loggingOut}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#374151] transition-colors hover:border-[#EF4444]/40 hover:bg-red-50 hover:text-[#DC2626] disabled:opacity-50 sm:px-3"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">
                  {loggingOut ? "Signing out..." : "Sign out"}
                </span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-5 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
