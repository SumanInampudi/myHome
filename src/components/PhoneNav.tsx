import { START_PAGES, useSettings } from "../settings";
import { Avatar } from "./Avatar";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { api, BOOKS_REFRESH } from "../api";
import { useAuth } from "../auth";
import { useDocumentAlerts } from "../documentAlerts";
import { useReminders } from "../reminders";
import { askDiscard, hasUnsaved } from "../unsaved";
import { Icon } from "./ui";
import type { IconName } from "./ui/Icon";

type Tab = { to: string; label: string; icon: IconName; end?: boolean };

export const TAB_CHOICES: Tab[] = [
  { to: "/books", label: "Home", icon: "home", end: true },
  { to: "/books/expenses", label: "Expenses", icon: "cash" },
  { to: "/books/revenue", label: "Income", icon: "bank" },
  { to: "/books/reports", label: "Reports", icon: "chart" },
  { to: "/books/cash", label: "Cash", icon: "wallet" },
  { to: "/books/investments", label: "Invest", icon: "invest" },
  { to: "/books/receivables", label: "Owed", icon: "labour" },
  { to: "/books/payables", label: "I owe", icon: "owe" },
  { to: "/books/bills", label: "Bills", icon: "calendar" },
  { to: "/books/documents", label: "Docs", icon: "document" },
  { to: "/books/receipts", label: "Receipts", icon: "paperclip" },
  { to: "/books/assets", label: "Assets", icon: "equipment" },
  { to: "/books/review", label: "Review", icon: "flag" },
  { to: "/books/search", label: "Search", icon: "search" },
];

const menuGroups: { label: string; links: { to: string; label: string; icon: IconName }[] }[] = [
  {
    label: "Money",
    links: [
      { to: "/books/cash", label: "Cash & bank", icon: "wallet" },
      { to: "/books/investments", label: "Investments", icon: "invest" },
      { to: "/books/receivables", label: "Owed to me", icon: "labour" },
      { to: "/books/payables", label: "I owe", icon: "owe" },
      { to: "/books/bills", label: "Bills", icon: "calendar" },
    ],
  },
  {
    label: "Records",
    links: [
      { to: "/books/documents", label: "Documents", icon: "document" },
      { to: "/books/receipts", label: "Receipts", icon: "paperclip" },
      { to: "/books/assets", label: "Assets", icon: "equipment" },
    ],
  },
  {
    label: "Check",
    links: [
      { to: "/books/review", label: "Review", icon: "flag" },
    ],
  },
  {
    label: "Account",
    links: [
      { to: "/books/revenue-components", label: "Income types", icon: "tag" },
      { to: "/books/reminders", label: "Reminders", icon: "bell" },
      { to: "/books/logins", label: "Signed-in devices", icon: "person" },
      { to: "/books/help", label: "Help", icon: "help" },
      { to: "/books/settings", label: "Settings", icon: "settings" },
    ],
  },
];

const menuLinks = menuGroups.flatMap((group) => group.links);

export function PhoneNav() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [flaggedExpenses, setFlaggedExpenses] = useState(0);
  const documentAlerts = useDocumentAlerts();
  const reminderCount = useReminders().data?.count ?? 0;
  const chosen = useSettings().tabs;
  const tabs = chosen.map((to) => TAB_CHOICES.find((tab) => tab.to === to)).filter((tab): tab is Tab => Boolean(tab));
  const moved = TAB_CHOICES.filter(
    (tab) => tab.to !== "/books/search" && !chosen.includes(tab.to) && !menuLinks.some((link) => link.to === tab.to),
  ).map((tab) => ({ to: tab.to, label: START_PAGES.find((page) => page.to === tab.to)?.label ?? tab.label, icon: tab.icon }));
  const groups = menuGroups.map((group, index) => (index === 0 ? { ...group, links: [...moved, ...group.links] } : group));
  const matches = (to: string) => pathname === to || (to !== "/books" && pathname.startsWith(`${to}/`));
  const menuActive = !tabs.some((tab) => matches(tab.to)) && [...moved, ...menuLinks].some((link) => matches(link.to));
  const reviewTab = chosen.includes("/books/review") ? "/books/review" : "/books/expenses";

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    let live = true;
    const load = () => {
      api<{ expenses: number }>("/api/review-count")
        .then((result) => {
          if (live) setFlaggedExpenses(result.expenses);
        })
        .catch(() => {});
    };
    load();
    window.addEventListener(BOOKS_REFRESH, load);
    return () => {
      live = false;
      window.removeEventListener(BOOKS_REFRESH, load);
    };
  }, [pathname === "/books/review"]);

  useEffect(() => {
    function onCount(event: Event) {
      const count = (event as CustomEvent<number>).detail;
      if (typeof count === "number") setFlaggedExpenses(count);
    }
    window.addEventListener("evleaf:review-count", onCount);
    return () => window.removeEventListener("evleaf:review-count", onCount);
  }, []);

  async function signOut() {
    if (hasUnsaved() && !(await askDiscard())) return;
    await logout();
    navigate("/");
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <>
      {menuOpen ? (
        <div className="phone-menu" role="dialog" aria-label="Menu">
          <button type="button" className="phone-menu-backdrop" aria-label="Close menu" onClick={() => setMenuOpen(false)} />
          <div className="phone-menu-sheet">
            <div className="phone-menu-head">
              <NavLink className="phone-menu-user" to="/books/settings" aria-label={`${user?.name ?? "Account"}, open settings`}>
                {user ? <Avatar userId={user.id} avatar={user.avatar} fallback={<span className="avatar avatar-empty"><Icon name="person" /></span>} /> : null}
                <strong>{user?.name}</strong>
              </NavLink>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setMenuOpen(false)}>
                <Icon name="x" />
              </button>
            </div>
            <nav className="phone-menu-list">
              {groups.map((group) => (
                <div className="phone-menu-group" key={group.label}>
                  <span>{group.label}</span>
                  {group.links.map((link) => (
                    <NavLink key={link.to} to={link.to} end={link.to === "/books"}>
                      <Icon name={link.icon} />
                      <span>{link.label}</span>
                      {link.to === "/books/documents" && documentAlerts.count > 0 ? (
                        <b className="menu-count" aria-label={`${documentAlerts.count} expiring soon`}>
                          {documentAlerts.count}
                        </b>
                      ) : null}
                      {link.to === "/books/reminders" && reminderCount > 0 ? (
                        <b className="menu-count" aria-label={`${reminderCount} reminders`}>
                          {reminderCount}
                        </b>
                      ) : null}
                    </NavLink>
                  ))}
                </div>
              ))}
              <button type="button" className="phone-menu-signout" onClick={() => void signOut()}>
                <Icon name="back" />
                <span>Sign out</span>
              </button>
            </nav>
          </div>
        </div>
      ) : null}

      <nav className="phone-tabs" aria-label="Main">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            aria-label={tab.to === reviewTab && flaggedExpenses > 0 ? `${tab.label}, ${flaggedExpenses} need review` : undefined}
          >
            <span className="phone-tab-icon">
              <Icon name={tab.icon} />
              {tab.to === reviewTab && flaggedExpenses > 0 ? (
                <b className="phone-tab-badge" aria-hidden="true">
                  {flaggedExpenses > 99 ? "99+" : flaggedExpenses}
                </b>
              ) : null}
            </span>
            <span>{tab.label}</span>
          </NavLink>
        ))}
        <button
          type="button"
          className={menuOpen || menuActive ? "active" : undefined}
          aria-label={documentAlerts.count > 0 ? `Menu, ${documentAlerts.count} documents expiring soon` : undefined}
          onClick={() => setMenuOpen(true)}
        >
          <span className="phone-tab-icon">
            <Icon name="more" />
            {documentAlerts.count > 0 ? (
              <b className="phone-tab-badge" aria-hidden="true">
                {documentAlerts.count > 99 ? "99+" : documentAlerts.count}
              </b>
            ) : null}
          </span>
          <span>Menu</span>
        </button>
      </nav>
    </>,
    document.body,
  );
}
