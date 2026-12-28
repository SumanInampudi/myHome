import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { useDocumentAlerts } from "../documentAlerts";
import { Icon } from "./ui";
import type { IconName } from "./ui/Icon";

const tabs: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: "/books", label: "Home", icon: "home", end: true },
  { to: "/books/expenses", label: "Expenses", icon: "cash" },
  { to: "/books/revenue", label: "Income", icon: "bank" },
  { to: "/books/reports", label: "Reports", icon: "chart" },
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
      { to: "/books/password", label: "Password", icon: "lock" },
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
  const menuActive = menuLinks.some((link) => pathname.startsWith(link.to));

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    let live = true;
    api<{ expenses: number }>("/api/review-count")
      .then((result) => {
        if (live) setFlaggedExpenses(result.expenses);
      })
      .catch(() => {});
    return () => {
      live = false;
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
              <strong>{user?.name}</strong>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setMenuOpen(false)}>
                <Icon name="x" />
              </button>
            </div>
            <nav className="phone-menu-list">
              {menuGroups.map((group) => (
                <div className="phone-menu-group" key={group.label}>
                  <span>{group.label}</span>
                  {group.links.map((link) => (
                    <NavLink key={link.to} to={link.to}>
                      <Icon name={link.icon} />
                      <span>{link.label}</span>
                      {link.to === "/books/documents" && documentAlerts.count > 0 ? (
                        <b className="menu-count" aria-label={`${documentAlerts.count} expiring soon`}>
                          {documentAlerts.count}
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
            aria-label={tab.to === "/books/expenses" && flaggedExpenses > 0 ? `${tab.label}, ${flaggedExpenses} need review` : undefined}
          >
            <span className="phone-tab-icon">
              <Icon name={tab.icon} />
              {tab.to === "/books/expenses" && flaggedExpenses > 0 ? (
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
