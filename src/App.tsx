import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth";
import { Shell } from "./components/Shell";
import { Boot } from "./components/ui";

const Home = lazy(() => import("./pages/Home").then((module) => ({ default: module.Home })));
const Login = lazy(() => import("./pages/Login").then((module) => ({ default: module.Login })));
const Register = lazy(() => import("./pages/Register").then((module) => ({ default: module.Register })));
const Dashboard = lazy(() => import("./pages/Dashboard").then((module) => ({ default: module.Dashboard })));
const Expenses = lazy(() => import("./pages/Expenses").then((module) => ({ default: module.Expenses })));
const Revenue = lazy(() => import("./pages/Revenue").then((module) => ({ default: module.Revenue })));
const Receivables = lazy(() => import("./pages/Receivables").then((module) => ({ default: module.Receivables })));
const Cash = lazy(() => import("./pages/Cash").then((module) => ({ default: module.Cash })));
const Payables = lazy(() => import("./pages/Payables").then((module) => ({ default: module.Payables })));
const RevenueComponents = lazy(() => import("./pages/RevenueComponents").then((module) => ({ default: module.RevenueComponents })));
const Reports = lazy(() => import("./pages/Reports").then((module) => ({ default: module.Reports })));
const Password = lazy(() => import("./pages/Password").then((module) => ({ default: module.Password })));
const Receipts = lazy(() => import("./pages/Receipts").then((module) => ({ default: module.Receipts })));
const ReviewDeck = lazy(() => import("./pages/ReviewDeck").then((module) => ({ default: module.ReviewDeck })));
const SiteMode = lazy(() => import("./pages/SiteMode").then((module) => ({ default: module.SiteMode })));
const Bills = lazy(() => import("./pages/Bills").then((module) => ({ default: module.Bills })));
const Assets = lazy(() => import("./pages/Assets").then((module) => ({ default: module.Assets })));
const Settlement = lazy(() => import("./pages/Settlement").then((module) => ({ default: module.Settlement })));

export function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<Screen><Home /></Screen>} />
        <Route path="/login" element={<Screen><Login /></Screen>} />
        <Route path="/register" element={<Screen><Register /></Screen>} />
        <Route element={<Private />}>
          <Route path="/books" element={<Dashboard />} />
          <Route path="/books/expenses" element={<Expenses />} />
          <Route path="/books/revenue" element={<Revenue />} />
          <Route path="/books/receivables" element={<Receivables />} />
          <Route path="/books/cash" element={<Cash />} />
          <Route path="/books/payables" element={<Payables />} />
          <Route path="/books/revenue-components" element={<RevenueComponents />} />
          <Route path="/books/reports" element={<Reports />} />
          <Route path="/books/password" element={<Password />} />
          <Route path="/books/receipts" element={<Receipts />} />
          <Route path="/books/review" element={<ReviewDeck />} />
          <Route path="/books/bills" element={<Bills />} />
          <Route path="/books/assets" element={<Assets />} />
          <Route path="/books/settlement" element={<Settlement />} />
        </Route>
        <Route element={<Private bare />}>
          <Route path="/books/site" element={<SiteMode />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

function Screen({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Boot />}>{children}</Suspense>;
}

function Private({ bare = false }: { bare?: boolean }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Boot />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (bare) {
    return (
      <Suspense fallback={<Boot />}>
        <Outlet />
      </Suspense>
    );
  }
  return (
    <Shell>
      <Suspense fallback={<Boot inline label="Loading…" />}>
        <Outlet />
      </Suspense>
    </Shell>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}
