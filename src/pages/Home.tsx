import { entryPath } from "../settings";
import { Link } from "react-router-dom";
import { useAuth } from "../auth";
import { ThemePicker } from "../components/ThemePicker";
import { BrandLockup, useTitle } from "../components/ui";

export function Home() {
  const { user, loading } = useAuth();
  useTitle("My Pocket");

  return (
    <>
      <header className="site-header">
        <div className="wrap site-header-inner">
          <BrandLockup />
          <div className="header-actions">
            {loading ? null : user ? (
              <Link className="btn primary" to={entryPath()}>
                Open My Pocket
              </Link>
            ) : (
              <>
                <Link className="btn ghost" to="/login">
                  Sign in
                </Link>
                <Link className="btn primary" to="/register">
                  Create account
                </Link>
              </>
            )}
            <ThemePicker />
          </div>
        </div>
      </header>
      <main>
        <div className="wrap">
          <section className="hero hero-plain">
            <div>
              <p className="eyebrow">Personal &amp; Home Books</p>
              <h1>Track your home expenses and monthly revenue.</h1>
              <p className="lede">
                A simple, private place to record daily home expenses and the income you receive every month.
                Plain, fast, and kept in Indian rupees.
              </p>
              <div className="hero-actions">
                {user ? (
                  <Link className="btn primary" to={entryPath()}>
                    Open My Pocket
                  </Link>
                ) : (
                  <>
                    <Link className="btn primary" to="/register">
                      Create account
                    </Link>
                    <Link className="btn ghost" to="/login">
                      Sign in
                    </Link>
                  </>
                )}
              </div>
            </div>
          </section>
          <section className="feature-grid feature-grid-two">
            <article className="feature">
              <span>01</span>
              <h2>Expenses</h2>
              <p>Capture each home cost by category and payment method. Groceries, rent, power, travel, or any type you add.</p>
            </article>
            <article className="feature">
              <span>02</span>
              <h2>Revenue</h2>
              <p>Record what comes in every month by source. Salary, rent, interest, and anything else you track.</p>
            </article>
          </section>
          <div className="caption">
            <span>Personal home books.</span>
            <span>Amounts are kept in Indian rupees. Dates follow IST.</span>
          </div>
        </div>
      </main>
      <footer className="site-footer">
        <div className="wrap">My Pocket · personal expenses &amp; revenue</div>
      </footer>
    </>
  );
}
