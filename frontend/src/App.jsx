import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/AuthContext.jsx";
import Footer from "./components/Footer.jsx";
import Navbar from "./components/Navbar.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import InspectPage from "./pages/InspectPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import LandingPage from "./pages/LandingPage.jsx";
import HistoryPage from "./pages/HistoryPage.jsx";
import InspectionDetailPage from "./pages/InspectionDetailPage.jsx";
import BatchPage from "./pages/BatchPage.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import AboutPage from "./pages/AboutPage.jsx";
import LiveInspectPage from "./pages/LiveInspectPage.jsx";
import CoilTrackingPage from "./pages/CoilTrackingPage.jsx";
import ReportsPage from "./pages/ReportsPage.jsx";
import DefectGuidePage from "./pages/DefectGuidePage.jsx";
import AdminPage from "./pages/AdminPage.jsx";
import ComparePage from "./pages/ComparePage.jsx";

function AppLayout() {
  const { token } = useAuth();
  return (
    <div className="app-shell flex min-h-screen flex-col bg-navy text-white lg:flex-row">
      {token && <Navbar />}
      <div className="app-main flex min-w-0 flex-1 flex-col">
        <div className="flex-1">
          <Routes>
            <Route path="/" element={token ? <Navigate to="/inspect" replace /> : <LandingPage />} />
            <Route path="/landing" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route element={<ProtectedRoute />}>
              <Route path="/inspect" element={<InspectPage />} />
              <Route path="/live" element={<LiveInspectPage />} />
              <Route path="/batch" element={<BatchPage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/history/:id" element={<InspectionDetailPage />} />
              <Route path="/compare" element={<ComparePage />} />
              <Route path="/coils" element={<CoilTrackingPage />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/guide" element={<DefectGuidePage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/admin" element={<AdminPage />} />
            </Route>
            <Route path="*" element={<Navigate to={token ? "/inspect" : "/"} replace />} />
          </Routes>
        </div>
        <Footer />
      </div>
    </div>
  );
}

export default function App() {
  return <AppLayout />;
}
