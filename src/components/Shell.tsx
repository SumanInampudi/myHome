import { type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { formatDateShort, setAmountsHidden, todayISO } from "../format";
import { useAmountsHidden } from "../hideAmounts";
import { PhoneNav } from "./PhoneNav";
import { ThemePicker } from "./ThemePicker";
import { Icon } from "./ui";
import { BrandMark } from "./ui/BrandMark";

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
          </div>
        </div>
      </header>
      <div className="app-main">{children}</div>
      <PhoneNav />
    </div>
  );
}
