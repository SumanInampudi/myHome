import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ThemePicker } from "../ThemePicker";
import { BrandLockup } from "./BrandLockup";
import { Panel } from "./Panel";

export function AuthFrame({ title, lede, children, footer }: { title: string; lede: string; children: ReactNode; footer: ReactNode }) {
  return (
    <main className="auth-screen">
      <Link to="/" className="auth-logo" aria-label="My Pocket">
        <BrandLockup />
      </Link>
      <div className="auth-card">
        <Panel>
          <h1>{title}</h1>
          <p className="lede">{lede}</p>
          {children}
        </Panel>
      </div>
      <ThemePicker compact />
      <p className="auth-footer">{footer}</p>
    </main>
  );
}
