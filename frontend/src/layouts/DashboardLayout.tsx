import React, { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  BarChart3,
  BookOpen,
  ClipboardCheck,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { cn } from "../lib/utils";

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

const PROF_NAV: NavItem[] = [
  { to: "/professor", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/professor/subjects", label: "Subjects", icon: BookOpen },
  { to: "/professor/exams", label: "Examinations", icon: FileText },
  { to: "/professor/reevaluations", label: "Re-evaluations", icon: RotateCcw },
];

const STUDENT_NAV: NavItem[] = [
  { to: "/student", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/student/results", label: "My results", icon: ClipboardCheck },
  { to: "/student/progress", label: "Progress & analytics", icon: BarChart3 },
];

export function DashboardLayout({
  children,
  fullBleed = false,
}: {
  children: React.ReactNode;
  fullBleed?: boolean;
}) {
  const { user, logout, aiMode } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = user?.role === "professor" ? PROF_NAV : STUDENT_NAV;

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-navy text-ivory">
      {/* Brand */}
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-champagne/50 bg-white/10 text-champagne shadow-sm">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <div className="font-display text-base font-semibold leading-none tracking-tight text-ivory">
              EduLens <span className="text-champagne">AI</span>
            </div>
            <div className="mt-1 text-[11px] font-medium text-ivory/65">
              {user?.role === "professor" ? "Professor portal" : "Student portal"}
            </div>
          </div>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="rounded-md p-1 text-ivory/70 hover:bg-white/10 hover:text-ivory lg:hidden"
          aria-label="Close menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Main navigation">
        <div className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-ivory/45">
          Workspace
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne",
                  isActive
                    ? "border-l-2 border-champagne bg-white/10 text-ivory"
                    : "text-ivory/75 hover:bg-white/5 hover:text-ivory"
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0 text-champagne" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}

        {/* Learning cycle indicator */}
        <div className="mt-8 px-1">
          <div className="rounded-xl border border-champagne/25 bg-white/5 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-champagne">
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI engine</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-ivory/80">
              Mode:{" "}
              <span className="font-semibold uppercase text-champagne">
                {aiMode}
              </span>
              {aiMode === "stub"
                ? " (local deterministic)"
                : " (Gemini API)"}
            </p>
            <div className="mt-2 flex items-center gap-1 text-[10.5px] font-medium text-ivory/60">
              <BookOpen className="h-3 w-3 text-champagne" />
              Evaluate → Explain → Practise
            </div>
          </div>
        </div>
      </nav>

      {/* User Footer */}
      <div className="border-t border-white/10 p-3">
        <div className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-champagne/40 bg-white/10 text-xs font-bold text-champagne">
            {user?.name
              ?.split(" ")
              .map((n) => n[0])
              .slice(0, 2)
              .join("")}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-ivory">
              {user?.name}
            </div>
            <div className="truncate text-[11px] text-ivory/65">
              {user?.roll_number || user?.email}
            </div>
          </div>
          <button
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            className="rounded-lg p-1.5 text-ivory/70 transition-colors hover:bg-white/10 hover:text-champagne focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-ivory text-ink">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-navy/20 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-navy/50 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-navy shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Mobile Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/10 bg-navy px-4 text-ivory lg:hidden">
          <button
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-1.5 text-ivory/80 hover:bg-white/10"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2 font-display text-sm font-semibold text-ivory">
            <GraduationCap className="h-4 w-4 text-champagne" />
            EduLens AI
          </div>
          <button
            onClick={handleLogout}
            className="rounded-lg p-1.5 text-ivory/80 hover:bg-white/10"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </header>

        <main
          className={cn(
            "min-h-0 flex-1",
            fullBleed ? "overflow-hidden" : "slim-scroll overflow-y-auto px-4 py-6 sm:px-6 lg:px-8"
          )}
        >
          {fullBleed ? (
            children
          ) : (
            <div className="mx-auto w-full max-w-6xl">{children}</div>
          )}
        </main>
      </div>
    </div>
  );
}
