import { Routes, Route, Navigate } from "react-router-dom";
import Sidebar from "./components/navigation/Sidebar";
import LoginPage from "./pages/LoginPage";
import LogoutPage from "./pages/LogoutPage";
import { lazy, Suspense, useEffect, useState } from "react";
import ProtectedRoute from "./components/navigation/ProtectedRoute";
import Cookies from "js-cookie";
import { jwtDecode } from "jwt-decode";
import NotFoundPage from "./pages/NotFoundPage";
import { SidebarProvider } from "./components/navigation/SidebarContext";
import { ThemeProvider } from "./components/theme/ThemeContext";
import ThemeToggle from "./components/theme/ThemeToggle";
import api from "./lib/api";
import { AccountAlertsProvider } from "./components/accounts/AccountAlerts";

// Each screen is loaded when it is first opened, so the login and the first
// page appear sooner (the whole app used to be one 560 kB file).
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const ProductsPage = lazy(() => import("./pages/ProductsPage"));
const CheckerPage = lazy(() => import("./pages/CheckerPage"));
const ScheduledPage = lazy(() => import("./pages/ScheduledPage"));
const CustomersPage = lazy(() => import("./pages/CustomersPage"));
const CustomerProfilePage = lazy(() => import("./pages/CustomerProfilePage"));
const ReportsPage = lazy(() => import("./pages/ReportsPage"));
const UsersPage = lazy(() => import("./pages/UsersPage"));
const OrdersPage = lazy(() => import("./pages/OrdersPage"));
const AdminOrdersPage = lazy(() => import("./pages/AdminOrdersPage"));
const FortniteAccountsPage = lazy(() => import("./pages/GameAccountsPage"));
const FortniteAdminAccountsPage = lazy(() => import("./pages/AdminGameAccountsPage"));

const PageLoading = () => (
  <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
    <div style={{ width: "30px", height: "30px", border: "3px solid var(--accent-border)", borderTop: "3px solid var(--accent)", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
    <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
  </div>
);

interface SessionPayload {
  admin?: boolean;
  exp: number;
  user_id: string;
  username: string;
}

const App = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const checkSession = async () => {
    const session = Cookies.get("session");
    if (!session) { setIsAuthenticated(false); setIsAdmin(false); setIsLoading(false); return; }
    try {
      const response = await api.get("/protected");
      if (response.status === 200) {
        const decoded = jwtDecode<SessionPayload>(session);
        setIsAuthenticated(true);
        setIsAdmin(decoded.admin === true);
      } else {
        Cookies.remove("session"); setIsAuthenticated(false); setIsAdmin(false);
      }
    } catch {
      Cookies.remove("session"); setIsAuthenticated(false); setIsAdmin(false);
    } finally { setIsLoading(false); }
  };

  useEffect(() => { checkSession(); }, []);

  if (isLoading) {
    return (
      <ThemeProvider>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"center", height:"100vh", background:"var(--bg-base)" }}>
          <div style={{ width:"36px", height:"36px", border:"3px solid var(--accent-border)", borderTop:"3px solid var(--accent)", borderRadius:"50%", animation:"spin 0.8s linear infinite" }} />
          <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
        </div>
      </ThemeProvider>
    );
  }

  const content = (
    <div style={{ display:"flex", minHeight:"100vh", background:"var(--bg-base)", color:"var(--text-primary)", fontFamily:"'Manrope',sans-serif", position:"relative" }}>
      {/* With a sidebar the toggle lives in it; floating, it covered page buttons */}
      {isAuthenticated ? <Sidebar admin={isAdmin} /> : <ThemeToggle />}
      <Suspense fallback={<PageLoading />}>
      <Routes>
        <Route path="/" element={isAuthenticated ? <Navigate to="/dashboard" replace /> : <LoginPage />} />
        <Route path="/dashboard" element={<ProtectedRoute isAuthenticated={isAuthenticated}><DashboardPage /></ProtectedRoute>} />
        <Route path="/gifts" element={<ProtectedRoute isAuthenticated={isAuthenticated}><ProductsPage /></ProtectedRoute>} />
        <Route path="/checker" element={<ProtectedRoute isAuthenticated={isAuthenticated}><CheckerPage /></ProtectedRoute>} />
        <Route path="/scheduled" element={<ProtectedRoute isAuthenticated={isAuthenticated}><ScheduledPage /></ProtectedRoute>} />
        <Route path="/customers" element={<ProtectedRoute isAuthenticated={isAuthenticated}><CustomersPage /></ProtectedRoute>} />
        <Route path="/customers/:id" element={<ProtectedRoute isAuthenticated={isAuthenticated}><CustomerProfilePage /></ProtectedRoute>} />
        <Route path="/reports" element={<ProtectedRoute isAuthenticated={isAuthenticated}><ReportsPage /></ProtectedRoute>} />
        {isAdmin && (<>
          <Route path="/usersadminaccounts" element={<ProtectedRoute isAuthenticated={isAuthenticated}><UsersPage /></ProtectedRoute>} />
          <Route path="/fortniteadminaccounts" element={<ProtectedRoute isAuthenticated={isAuthenticated}><FortniteAdminAccountsPage /></ProtectedRoute>} />
          <Route path="/transactionsadminhistory" element={<ProtectedRoute isAuthenticated={isAuthenticated}><AdminOrdersPage /></ProtectedRoute>} />
        </>)}
        <Route path="/fortniteaccounts" element={<ProtectedRoute isAuthenticated={isAuthenticated}><FortniteAccountsPage /></ProtectedRoute>} />
        <Route path="/transactionshistory" element={<ProtectedRoute isAuthenticated={isAuthenticated}><OrdersPage /></ProtectedRoute>} />
        <Route path="/logout" element={<ProtectedRoute isAuthenticated={isAuthenticated}><LogoutPage /></ProtectedRoute>} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      </Suspense>
    </div>
  );

  return (
    <ThemeProvider>
      <SidebarProvider>
        {/* Only signed in: it polls the API, and a 401 would bounce to the login */}
        {isAuthenticated
          ? <AccountAlertsProvider admin={isAdmin}>{content}</AccountAlertsProvider>
          : content}
      </SidebarProvider>
    </ThemeProvider>
  );
};

export default App;
