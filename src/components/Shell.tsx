import type { ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import mark from "../../brand/archive/logo-icon.svg";
import flag from "../../brand/signs/evleaf-feather-flag.jpg";
import monument from "../../brand/signs/evleaf-monument-sign.jpg";
import wall from "../../brand/signs/evleaf-wall-sign.jpg";
import wayfinding from "../../brand/signs/evleaf-wayfinding-sign.jpg";
import { useAuth } from "../auth";
import { TextButton, TextLink } from "./ui";

const links = [
  { to: "/books", label: "Overview", end: true },
  { to: "/books/expenses", label: "Expenses", end: false },
  { to: "/books/expense-types", label: "Types", end: false },
  { to: "/books/investments", label: "Investments", end: false },
  { to: "/books/revenue", label: "Revenue", end: false },
  { to: "/books/revenue-components", label: "Components", end: false },
  { to: "/books/reports", label: "Reports", end: false },
];

const bannerPhotos = [
  { src: wall, alt: "" },
  { src: wayfinding, alt: "" },
  { src: monument, alt: "" },
  { src: flag, alt: "" },
];

export function Shell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function signOut() {
    await logout();
    navigate("/");
  }

  return (
    <div className="app-shell">
      <header className="top-banner">
        <div className="banner-photos" aria-hidden="true">
          {bannerPhotos.map((photo) => (
            <img key={photo.src} src={photo.src} alt={photo.alt} />
          ))}
        </div>
        <div className="banner-row">
          <NavLink to="/books" end className="banner-brand" aria-label="EvLeaf overview">
            <img className="side-mark" src={mark} alt="" />
            <span>EvLeaf</span>
          </NavLink>
          <nav className="banner-nav" aria-label="Books">
            {links.map((link) => (
              <NavLink key={link.to} to={link.to} end={link.end}>
                {link.label}
              </NavLink>
            ))}
          </nav>
          <div className="banner-user">
            <b>{user?.name}</b>
            <TextLink to="/books/password">Password</TextLink>
            <TextButton onClick={() => void signOut()}>Sign out</TextButton>
          </div>
        </div>
      </header>
      <div className="app-main">{children}</div>
    </div>
  );
}
