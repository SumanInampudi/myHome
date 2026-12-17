import { Link } from "react-router-dom";
import canopy from "../../brand/signs/evleaf-canopy-sign.jpg";
import charger from "../../brand/signs/evleaf-charger.jpg";
import door from "../../brand/signs/evleaf-door-decal.jpg";
import flag from "../../brand/signs/evleaf-feather-flag.jpg";
import floor from "../../brand/signs/evleaf-floor-decal.jpg";
import monument from "../../brand/signs/evleaf-monument-sign.jpg";
import wall from "../../brand/signs/evleaf-wall-sign.jpg";
import wayfinding from "../../brand/signs/evleaf-wayfinding-sign.jpg";
import { useAuth } from "../auth";
import { ThemeToggle } from "../components/ThemeToggle";
import { BrandLockup, useTitle } from "../components/ui";

const signs = [
  { src: wall, title: "Wall sign", alt: "EvLeaf wall sign on a station building" },
  { src: monument, title: "Monument sign", alt: "EvLeaf monument sign beside a charger" },
  { src: wayfinding, title: "Wayfinding", alt: "EvLeaf wayfinding sign with an arrow" },
  { src: flag, title: "Feather flag", alt: "EvLeaf feather flag at a driveway" },
  { src: canopy, title: "Canopy sign", alt: "EvLeaf canopy sign over a charger" },
  { src: charger, title: "Charger", alt: "EvLeaf charger at night" },
  { src: door, title: "Door decal", alt: "EvLeaf door decal" },
  { src: floor, title: "Floor decal", alt: "EvLeaf floor decal" },
];

export function Home() {
  const { user, loading } = useAuth();
  useTitle("EvLeaf");

  return (
    <>
      <header className="site-header">
        <div className="wrap site-header-inner">
          <BrandLockup />
          <div className="header-actions">
            <ThemeToggle />
            {loading ? null : user ? (
              <Link className="btn primary" to="/books">
                Open the books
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
          </div>
        </div>
      </header>
      <main>
        <div className="wrap">
          <section className="hero">
            <div>
              <p className="eyebrow">EV Charging Station</p>
              <h1>The books for the people building EvLeaf.</h1>
              <p className="lede">
                A private place for the partnership to record expenses, who invested, and the revenue coming in.
                Five accounts. Passwords you choose. The numbers stay with you.
              </p>
              <div className="hero-actions">
                {user ? (
                  <Link className="btn primary" to="/books">
                    Open the books
                  </Link>
                ) : (
                  <>
                    <Link className="btn primary" to="/register">
                      Join with the partner code
                    </Link>
                    <Link className="btn ghost" to="/login">
                      Sign in
                    </Link>
                  </>
                )}
              </div>
            </div>
            <figure className="hero-figure">
              <img src={wall} alt="EvLeaf wall sign on a station building" />
            </figure>
          </section>
          <section className="feature-grid">
            <article className="feature">
              <span>01</span>
              <h2>Expenses</h2>
              <p>Capture each cost and the type it belongs to. Power, rent, equipment, or a type you add.</p>
            </article>
            <article className="feature">
              <span>02</span>
              <h2>Investments</h2>
              <p>Write down who put money in and how much. Pick a partner, or type another name.</p>
            </article>
            <article className="feature">
              <span>03</span>
              <h2>Revenue</h2>
              <p>Record what came in by component. Charging, memberships, and anything else you track.</p>
            </article>
          </section>
          <section className="sign-gallery" aria-label="EvLeaf sign boards">
            {signs.map((sign) => (
              <figure key={sign.title} className="sign-card">
                <img src={sign.src} alt={sign.alt} />
                <figcaption>{sign.title}</figcaption>
              </figure>
            ))}
          </section>
          <div className="caption">
            <span>Shared books for the partnership.</span>
            <span>Amounts are kept in Indian rupees. Dates follow IST.</span>
          </div>
        </div>
      </main>
      <footer className="site-footer">
        <div className="wrap">EvLeaf · private partnership site</div>
      </footer>
    </>
  );
}
