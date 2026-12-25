import { type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { formatDateShort, todayISO } from "../format";
import { PhoneNav } from "./PhoneNav";
import { Icon } from "./ui";

export function Shell({ children }: { children: ReactNode }) {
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
      <PhoneNav />
    </div>
  );
}
