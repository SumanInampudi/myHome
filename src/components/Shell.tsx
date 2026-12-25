import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { formatDateShort, todayISO } from "../format";
import { Icon } from "./ui";
import type { IconName } from "./ui/Icon";

const tabs: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: "/books", label: "Home", icon: "home", end: true },
  { to: "/books/site", label: "Site Mode", icon: "power" },
  { to: "/books/revenue", label: "Income", icon: "bank" },
  { to: "/books/receivables", label: "Owed", icon: "labour" },
];

const menuLinks: { to: string; label: string; icon: IconName }[] = [
  { to: "/books/site", label: "Site Mode", icon: "power" },
  { to: "/books/expenses", label: "Expenses", icon: "cash" },
  { to: "/books/payables", label: "I owe", icon: "flag" },
  { to: "/books/cash", label: "Cash", icon: "cash" },
  { to: "/books/reports", label: "Reports", icon: "chart" },
  { to: "/books/review", label: "Review", icon: "flag" },
  { to: "/books/receipts", label: "Receipts", icon: "paperclip" },
  { to: "/books/bills", label: "Bills", icon: "calendar" },
  { to: "/books/assets", label: "Assets", icon: "equipment" },
  { to: "/books/revenue-components", label: "Income types", icon: "tag" },
  { to: "/books/password", label: "Password", icon: "lock" },
];

export function Shell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuActive = menuLinks.some((link) => pathname.startsWith(link.to));

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  async function signOut() {
    await logout();
    navigate("/");
  }

  return (
    <div className="app-shell phone-shell">
      <header className="top-banner">
        <div className="banner-row phone-top">
          <NavLink to="/books" end className="banner-brand" aria-label="My Pocket overview">
            <span className="pocket-mark" aria-hidden="true">
              <Icon name="pocket" />
            </span>
            <span className="banner-brand-text">
              <b>My Pocket</b>
              <small>Home books</small>
            </span>
          </NavLink>
          <time className="header-date" dateTime={todayISO()}>{formatDateShort(todayISO())}</time>
        </div>
      </header>
      <div className="app-main">{children}</div>

      {menuOpen ? (
        <div className="phone-menu" role="dialog" aria-label="Menu">
          <button type="button" className="phone-menu-backdrop" aria-label="Close menu" onClick={() => setMenuOpen(false)} />
          <div className="phone-menu-sheet">
            <div className="phone-menu-head">
              <strong>{user?.name}</strong>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setMenuOpen(false)}>
                <Icon name="x" />
              </button>
            </div>
            <nav className="phone-menu-list">
              {menuLinks.map((link) => (
                <NavLink key={link.to} to={link.to}>
                  <Icon name={link.icon} />
                  <span>{link.label}</span>
                </NavLink>
              ))}
              <button type="button" onClick={() => void signOut()}>
                <Icon name="back" />
                <span>Sign out</span>
              </button>
            </nav>
          </div>
        </div>
      ) : null}

      <nav className="phone-tabs" aria-label="Main">
        {tabs.map((tab) => (
          <NavLink key={tab.to} to={tab.to} end={tab.end}>
            <Icon name={tab.icon} />
            <span>{tab.label}</span>
          </NavLink>
        ))}
        <button type="button" className={menuOpen || menuActive ? "active" : undefined} onClick={() => setMenuOpen(true)}>
          <Icon name="more" />
          <span>Menu</span>
        </button>
      </nav>
    </div>
  );
}
