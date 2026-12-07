import { useCallback, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Loader2, RefreshCw } from "lucide-react";
import AuthCockpitPage from "./components/auth/AuthCockpitPage";
import { ProtectedRoute } from "./components/auth/RouteGuards";
import TopNavShell from "./components/layout/TopNavShell";
import BentoDashboard from "./components/showroom/BentoDashboard";
import ChatStudioPage from "./components/studio/ChatStudioPage";
import BrochureVaultPage from "./components/vault/BrochureVaultPage";
import {
  API_BASE_URL,
  clearStoredToken,
  fetchCurrentUser,
  fetchHealthStatus,
  getStoredToken,
  logoutUser,
  setStoredToken,
  setUnauthorizedHandler,
} from "./services/api";

function WorkspaceApp() {
  const navigate = useNavigate();
  const location = useLocation();

  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(() => Boolean(getStoredToken()));
  const [authRestoreError, setAuthRestoreError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [chatLaunchContext, setChatLaunchContext] = useState(null);
  const [healthState, setHealthState] = useState({
    loading: true,
    status: "checking",
    data: null,
    error: null,
  });

  const checkHealth = useCallback(async () => {
    setHealthState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const data = await fetchHealthStatus();
      setHealthState({
        loading: false,
        status: data?.status === "ok" ? "ok" : "degraded",
        data,
        error: null,
      });
    } catch (err) {
      setHealthState({
        loading: false,
        status: "offline",
        data: null,
        error: err?.message || "Unable to reach backend API",
      });
    }
  }, []);

  const restoreSession = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setAuthRestoreError("");
      setAuthLoading(false);
      return;
    }

    setAuthLoading(true);
    setAuthRestoreError("");
    try {
      const profile = await fetchCurrentUser();
      setUser(profile);
    } catch (err) {
      const statusCode = err?.response?.status;
      if (statusCode === 401 || statusCode === 403) {
        clearStoredToken();
        setUser(null);
      } else {
        setAuthRestoreError(
          "Unable to verify your session with the backend API. Retry or return to sign in."
        );
      }
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearStoredToken();
      setUser(null);
      setAuthRestoreError("");
      navigate("/login", { replace: true });
    });
    return () => setUnauthorizedHandler(null);
  }, [navigate]);

  useEffect(() => {
    checkHealth();
    restoreSession();
  }, [checkHealth, restoreSession]);

  function handleAuthSuccess(authPayload) {
    if (authPayload?.access_token) {
      setStoredToken(authPayload.access_token);
    }
    setAuthRestoreError("");
    setUser(authPayload?.user || null);
    const fromLocation = location.state?.from;
    const returnPath =
      fromLocation?.pathname && fromLocation.pathname !== "/login"
        ? `${fromLocation.pathname}${fromLocation.search || ""}`
        : "/";
    navigate(returnPath, { replace: true });
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logoutUser();
    } catch {
      // Clear local session even if token already expired
    } finally {
      clearStoredToken();
      setUser(null);
      setLoggingOut(false);
      navigate("/login", { replace: true });
    }
  }

  function handleLaunchAssistant({ vehicleModel = "", prompt = "" } = {}) {
    setChatLaunchContext({
      key: Date.now(),
      vehicleModel,
      prompt,
    });
    navigate("/studio");
  }

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0F1117] text-[#E5E7EB]">
        <div className="flex items-center gap-3 rounded-2xl border border-[#262B38] bg-[#181B23] px-5 py-3.5 text-sm font-medium">
          <Loader2 className="h-4 w-4 animate-spin text-[#3B82F6]" />
          <span>Verifying session...</span>
        </div>
      </div>
    );
  }

  if (authRestoreError && !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0F1117] px-4 text-[#E5E7EB]">
        <div className="w-full max-w-md rounded-2xl border border-[#262B38] bg-[#181B23] p-6 shadow-xl">
          <p className="font-mono text-[11px] font-semibold tracking-wider text-[#FB923C] uppercase">
            Session Check Paused
          </p>
          <p className="mt-2 text-sm leading-relaxed text-[#D1D5DB]">
            {authRestoreError}
          </p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => {
                checkHealth();
                restoreSession();
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Session
            </button>
            <button
              type="button"
              onClick={() => {
                clearStoredToken();
                setAuthRestoreError("");
                navigate("/login", { replace: true });
              }}
              className="inline-flex items-center rounded-xl border border-[#374151] px-4 py-2 text-xs font-semibold text-[#D1D5DB] hover:bg-[#262B38]"
            >
              Back to Sign In
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={
          user ? (
            <Navigate to="/" replace />
          ) : (
            <AuthCockpitPage
              onAuthSuccess={handleAuthSuccess}
              healthState={healthState}
              onRetryHealth={checkHealth}
            />
          )
        }
      />

      <Route element={<ProtectedRoute user={user} />}>
        <Route
          path="/"
          element={
            <TopNavShell
              user={user}
              healthState={healthState}
              onRetryHealth={checkHealth}
              onLogout={handleLogout}
              loggingOut={loggingOut}
            >
              <BentoDashboard
                healthState={healthState}
                apiBaseUrl={API_BASE_URL}
                user={user}
                onLaunchAssistant={handleLaunchAssistant}
                mode="dashboard"
              />
            </TopNavShell>
          }
        />

        <Route
          path="/dashboard"
          element={
            <TopNavShell
              user={user}
              healthState={healthState}
              onRetryHealth={checkHealth}
              onLogout={handleLogout}
              loggingOut={loggingOut}
            >
              <BentoDashboard
                healthState={healthState}
                apiBaseUrl={API_BASE_URL}
                user={user}
                onLaunchAssistant={handleLaunchAssistant}
                mode="dashboard"
              />
            </TopNavShell>
          }
        />

        <Route
          path="/showroom"
          element={
            <TopNavShell
              user={user}
              healthState={healthState}
              onRetryHealth={checkHealth}
              onLogout={handleLogout}
              loggingOut={loggingOut}
            >
              <BentoDashboard
                healthState={healthState}
                apiBaseUrl={API_BASE_URL}
                user={user}
                onLaunchAssistant={handleLaunchAssistant}
                mode="showroom"
              />
            </TopNavShell>
          }
        />

        <Route
          path="/vault"
          element={
            <TopNavShell
              user={user}
              healthState={healthState}
              onRetryHealth={checkHealth}
              onLogout={handleLogout}
              loggingOut={loggingOut}
            >
              <BrochureVaultPage onAskAboutVehicle={handleLaunchAssistant} />
            </TopNavShell>
          }
        />

        <Route
          path="/studio"
          element={
            <TopNavShell
              user={user}
              healthState={healthState}
              onRetryHealth={checkHealth}
              onLogout={handleLogout}
              loggingOut={loggingOut}
            >
              <ChatStudioPage
                launchContext={chatLaunchContext}
                onConsumeLaunchContext={() => setChatLaunchContext(null)}
              />
            </TopNavShell>
          }
        />

        <Route
          path="/studio/:sessionId"
          element={
            <TopNavShell
              user={user}
              healthState={healthState}
              onRetryHealth={checkHealth}
              onLogout={handleLogout}
              loggingOut={loggingOut}
            >
              <ChatStudioPage
                launchContext={chatLaunchContext}
                onConsumeLaunchContext={() => setChatLaunchContext(null)}
              />
            </TopNavShell>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to={user ? "/" : "/login"} replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <WorkspaceApp />
    </BrowserRouter>
  );
}
