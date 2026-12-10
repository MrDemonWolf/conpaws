"use client";

import { CompassPaw } from "@conpaws/ui/components/compass-paw";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { signOut, signOutEverywhere } from "../app/sign-in/actions";
import type { AdminSession } from "../lib/auth";
import type { ConsoleAccount } from "../lib/orgs";
import { Icon } from "./icons";
import { InstallAppButton, PwaRuntime } from "./pwa-client";

interface NavLink {
  href: string;
  label: string;
  /** A shorter label for the phone tab bar. */
  short?: string;
  icon: "calendar" | "grid" | "building" | "users" | "activity";
  /** Other sections that count as this one, such as an org's team page. */
  also?: string[];
}

/**
 * The sections this person can use. It hides what they cannot open; the
 * pages' own gates are what refuse it. The Organizations screen is the
 * platform owner's. Org staff manage their team from Team, which also
 * covers /organizations/<their org>.
 */
export function consoleNavLinks(account: ConsoleAccount): NavLink[] {
  return [
    { href: "/conventions", label: "Conventions", icon: "calendar" },
    { href: "/overview", label: "Overview", icon: "grid" },
    ...(account.manageOrganizations
      ? [
          {
            href: "/organizations",
            label: "Organizations",
            short: "Orgs",
            icon: "building" as const,
          },
        ]
      : []),
    {
      href: "/team",
      label: "Team",
      icon: "users",
      also: account.kind === "org" ? ["/organizations"] : undefined,
    },
    { href: "/activity", label: "Activity", icon: "activity" },
  ];
}

function isCurrent(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavItem({ href, label, short, icon, also }: NavLink) {
  const pathname = usePathname();
  const active = [href, ...(also ?? [])].some((path) =>
    isCurrent(pathname, path),
  );
  return (
    <Link
      href={href as Route}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-[10px] font-semibold leading-none transition md:flex-row md:justify-center md:gap-2 md:px-3 md:text-xs lg:justify-start lg:px-3 lg:text-sm ${active ? "bg-sky-50 text-[#091533] ring-1 ring-sky-100" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}
    >
      <Icon name={icon} className="size-4 shrink-0 md:size-[17px]" />
      {short ? (
        <>
          <span className="truncate md:hidden">{short}</span>
          <span className="hidden truncate md:inline">{label}</span>
        </>
      ) : (
        <span className="truncate">{label}</span>
      )}
    </Link>
  );
}

/**
 * Closes the account menu on Escape or a click outside it. The menu is a
 * plain <details>, which does neither by itself.
 */
function useDismissableMenu() {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: KeyboardEvent | PointerEvent) => {
      const element = menu.current;
      if (!element?.open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        element.open = false;
        element.querySelector("summary")?.focus();
      } else if (!element.contains(event.target as Node)) {
        element.open = false;
      }
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, []);
  return menu;
}

export function ConsoleShell({
  session,
  account,
  children,
}: {
  session: AdminSession;
  account: ConsoleAccount;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const menu = useDismissableMenu();
  const accountName = session.displayName ?? "Account";
  const links = consoleNavLinks(account);
  return (
    <div className="min-h-screen bg-[#f5f7fb] lg:pl-56">
      <a
        href="#admin-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white focus:p-3"
      >
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 flex-col overflow-y-auto border-r border-slate-200 bg-white px-4 py-5 lg:flex">
        <Link
          href="/conventions"
          className="mb-8 flex items-center gap-3 rounded-lg px-2 font-display font-bold text-[#091533]"
        >
          <span className="grid size-9 place-items-center rounded-xl bg-[#091533] text-[#0faced]">
            <CompassPaw className="size-6" />
          </span>
          ConPaws Admin
        </Link>
        <nav aria-label="Main navigation" className="grid gap-1">
          {links.map((item) => (
            <NavItem key={item.href} {...item} />
          ))}
        </nav>
      </aside>
      <header className="admin-header sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex min-h-16 w-full max-w-[1360px] items-center gap-2 px-4 sm:gap-3 sm:px-6 lg:gap-6 lg:px-10">
          <Link
            href="/conventions"
            aria-label="ConPaws Admin workspace"
            className="flex shrink-0 items-center gap-2.5 rounded-xl outline-none focus-visible:ring-4 focus-visible:ring-sky-200 lg:hidden"
          >
            <span className="grid size-9 place-items-center rounded-xl bg-[#091533] text-[#0faced]">
              <CompassPaw className="size-6" />
            </span>
            <span className="font-display text-base font-bold tracking-tight text-[#091533]">
              ConPaws
            </span>
            <span className="hidden border-l border-slate-200 pl-2 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 sm:block">
              Admin
            </span>
          </Link>

          <InstallAppButton />

          <details
            // A new page starts with the menu closed.
            key={pathname}
            ref={menu}
            className="relative ml-auto shrink-0"
          >
            <summary
              aria-label={`Account: ${accountName}, ${account.badge}`}
              className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-1.5 outline-none focus-visible:ring-4 focus-visible:ring-sky-200 sm:gap-3 [&::-webkit-details-marker]:hidden"
            >
              <span
                aria-hidden="true"
                className="grid size-8 place-items-center rounded-full bg-sky-100 font-display text-xs font-bold text-[#091533]"
              >
                {Array.from(accountName)[0]?.toUpperCase()}
              </span>
              <span className="hidden min-w-0 text-left lg:block">
                <span className="block max-w-40 truncate text-xs font-semibold text-slate-800">
                  {accountName}
                </span>
                <span className="mt-0.5 block max-w-40 truncate text-[10px] text-slate-500">
                  {account.badge}
                </span>
              </span>
              <span className="hidden max-w-48 truncate text-xs font-semibold text-slate-600 sm:block lg:hidden">
                {account.badge}
              </span>
            </summary>
            <div className="absolute right-0 z-30 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
              <p className="break-all px-3 pt-2 text-sm font-semibold text-[#091533]">
                {accountName}
              </p>
              <p className="px-3 pb-2 text-xs text-slate-500">
                {account.badge}
              </p>
              {account.orgs.length > 1 ? (
                <ul
                  aria-label="Your organizations"
                  className="grid gap-0.5 px-3 pb-2 text-xs text-slate-600"
                >
                  {account.orgs.map((org) => (
                    <li key={org.name} className="break-words">
                      {org.name} · {org.role}
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="break-all px-3 pb-2 text-xs text-slate-600">
                {session.email}
              </p>
              <Link
                href="/account"
                className="flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-slate-800 hover:bg-slate-100 focus-visible:bg-slate-100"
              >
                Account settings
              </Link>
              <form action={signOut}>
                <button
                  type="submit"
                  className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none"
                >
                  Sign out
                </button>
              </form>
              <form action={signOutEverywhere}>
                <button
                  type="submit"
                  className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm text-slate-600 hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none"
                >
                  Sign out on all devices
                </button>
              </form>
            </div>
          </details>
        </div>
      </header>

      <PwaRuntime />

      <main
        id="admin-content"
        tabIndex={-1}
        className="admin-main mx-auto w-full max-w-[1360px] px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10"
      >
        {children}
        <footer className="mt-12 border-t border-slate-200 py-5 text-xs text-slate-500">
          ConPaws Admin <span className="mx-1.5">·</span> Published catalog
          revisions are stored here; attendee downloads are a separate release
          gate
        </footer>
      </main>

      <nav
        aria-label="Main navigation"
        className={`admin-mobile-nav fixed inset-x-0 bottom-0 z-20 grid ${links.length > 4 ? "grid-cols-5" : "grid-cols-4"} gap-1 border-t border-slate-200/80 bg-white/95 px-3 pt-2 shadow-[0_-8px_24px_rgba(9,21,51,0.08)] backdrop-blur lg:hidden`}
      >
        {links.map((item) => (
          <NavItem key={item.href} {...item} />
        ))}
      </nav>
    </div>
  );
}
