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
const ExpenseTypes = lazy(() => import("./pages/ExpenseTypes").then((module) => ({ default: module.ExpenseTypes })));
const Investments = lazy(() => import("./pages/Investments").then((module) => ({ default: module.Investments })));
const Revenue = lazy(() => import("./pages/Revenue").then((module) => ({ default: module.Revenue })));
const RevenueComponents = lazy(() => import("./pages/RevenueComponents").then((module) => ({ default: module.RevenueComponents })));
const Reports = lazy(() => import("./pages/Reports").then((module) => ({ default: module.Reports })));
const Password = lazy(() => import("./pages/Password").then((module) => ({ default: module.Password })));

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
          <Route path="/books/expense-types" element={<ExpenseTypes />} />
          <Route path="/books/investments" element={<Investments />} />
          <Route path="/books/revenue" element={<Revenue />} />
          <Route path="/books/revenue-components" element={<RevenueComponents />} />
          <Route path="/books/reports" element={<Reports />} />
          <Route path="/books/password" element={<Password />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

function Screen({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Boot />}>{children}</Suspense>;
}

function Private() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Boot />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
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
