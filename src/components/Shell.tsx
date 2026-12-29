import { useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../auth";
import { Avatar, ProfilePhoto } from "./Avatar";
import { formatDateShort, setAmountsHidden, todayISO } from "../format";
import { useAmountsHidden } from "../hideAmounts";
import { PhoneNav } from "./PhoneNav";
import { ThemePicker } from "./ThemePicker";
import { Icon } from "./ui";
import { BrandMark } from "./ui/BrandMark";

function AccountMenu() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="account-menu" ref={root}>
      <button
        type="button"
        className="icon-btn banner-account"
        aria-label={user ? `Account, ${user.name}` : "Account"}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={user?.name ?? "Account"}
        onClick={() => setOpen((value) => !value)}
      >
        {user ? <Avatar userId={user.id} avatar={user.avatar} fallback={<Icon name="person" />} className="banner-avatar" /> : <Icon name="person" />}
      </button>
      {/* Stays mounted so the photo cropper survives closing this menu. */}
      <div className="account-pop" role="dialog" aria-label="Account details" hidden={!open}>
        <ProfilePhoto onCrop={() => setOpen(false)} />
        <b>{user?.name}</b>
        <span>{user?.email}</span>
        <NavLink className="btn ghost small account-settings" to="/books/settings" onClick={() => setOpen(false)}>
          <Icon name="settings" /> Settings
        </NavLink>
      </div>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const amountsHidden = useAmountsHidden();
  return (
    <div className="app-shell phone-shell">
      <header className="top-banner">
        <div className="banner-row phone-top">
          <NavLink to="/books" end className="banner-brand" aria-label="My Pocket overview">
            <BrandMark />
            <span className="banner-brand-text">
              <b>My Pocket</b>
              <small>Home books</small>
            </span>
          </NavLink>
          <div className="header-tools">
            <time className="header-date" dateTime={todayISO()}>{formatDateShort(todayISO())}</time>
            <button
              type="button"
              className={amountsHidden ? "icon-btn amounts-toggle on" : "icon-btn amounts-toggle"}
              aria-label={amountsHidden ? "Show amounts" : "Hide amounts"}
              title={amountsHidden ? "Show amounts" : "Hide amounts"}
              aria-pressed={amountsHidden}
              onClick={() => setAmountsHidden(!amountsHidden)}
            >
              <Icon name={amountsHidden ? "eyeoff" : "eye"} />
            </button>
            <NavLink to="/books/search" className="icon-btn" aria-label="Search" title="Search">
              <Icon name="search" />
            </NavLink>
            <button type="button" className="icon-btn" aria-label="Refresh" title="Refresh" onClick={() => window.location.reload()}>
              <Icon name="refresh" />
            </button>
            <ThemePicker />
            <AccountMenu />
          </div>
        </div>
      </header>
      <div className="app-main">{children}</div>
      <PhoneNav />
    </div>
  );
}
