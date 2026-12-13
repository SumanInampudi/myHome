import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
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
  { to: "/books/investments", label: "Investments", end: false },
  { to: "/books/revenue", label: "Revenue", end: false },
  { to: "/books/reports", label: "Reports", end: false },
];

const moreGroups = [
  {
    title: "Daily",
    links: [
      { to: "/books/review", label: "Review" },
      { to: "/books/receipts", label: "Receipts" },
      { to: "/books/bills", label: "Bills" },
    ],
  },
  {
    title: "Records",
    links: [
      { to: "/books/assets", label: "Assets" },
      { to: "/books/settlement", label: "Settlement" },
      { to: "/books/revenue-components", label: "Components" },
    ],
  },
];

const bannerPhotos = [
  { src: wall, alt: "" },
  { src: wayfinding, alt: "" },
  { src: monument, alt: "" },
  { src: flag, alt: "" },
];

function MoreMenu() {
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState({ top: 0, left: 0, width: 320 });
  const root = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const inside = moreGroups.some((group) => group.links.some((link) => pathname.startsWith(link.to)));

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
    <div className="more-nav" ref={root}>
      <button
        type="button"
        className={inside || open ? "more-toggle active" : "more-toggle"}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const width = Math.min(520, window.innerWidth - 16);
          setBox({ top: rect.bottom + 6, left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)), width });
          setOpen((value) => !value);
        }}
      >
        More <span aria-hidden="true">▾</span>
      </button>
      {open ? (
        <div className="more-pop" role="menu" style={{ top: box.top, left: box.left, width: box.width }}>
          {moreGroups.map((group) => (
            <div key={group.title} className="more-group">
              <span>{group.title}</span>
              {group.links.map((link) => (
                <NavLink key={link.to} to={link.to} role="menuitem">
                  {link.label}
                </NavLink>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function BooksNav() {
  const { pathname } = useLocation();
  const navRef = useRef<HTMLElement>(null);
  const [ink, setInk] = useState({ left: 0, width: 0 });

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    function place() {
      const root = navRef.current;
      if (!root) return;
      const active =
        (root.querySelector(":scope > a.active") as HTMLElement | null) ??
        (root.querySelector(":scope > .more-nav .more-toggle.active") as HTMLElement | null);
      if (!active) {
        setInk({ left: 0, width: 0 });
        return;
      }
      const box = root.getBoundingClientRect();
      const item = active.getBoundingClientRect();
      setInk({ left: item.left - box.left, width: item.width });
    }
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [pathname]);

  return (
    <nav className="banner-nav" ref={navRef} aria-label="Books">
      {links.map((link) => (
        <NavLink key={link.to} to={link.to} end={link.end}>
          {link.label}
        </NavLink>
      ))}
      <MoreMenu />
      <i className="nav-ink" style={{ left: ink.left, width: ink.width }} aria-hidden="true" />
    </nav>
  );
}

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
          <BooksNav />
          <Link className="site-jump" to="/books/site">
            Site mode
          </Link>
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
