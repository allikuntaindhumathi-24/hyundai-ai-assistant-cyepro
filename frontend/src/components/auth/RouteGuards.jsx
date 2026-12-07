import { Navigate, Outlet, useLocation } from "react-router-dom";

/**
 * Route guard protecting authenticated workspace routes.
 * Redirects unauthenticated visitors to /login while preserving the destination path.
 */
export function ProtectedRoute({ user, redirectTo = "/login" }) {
  const location = useLocation();

  if (!user) {
    return (
      <Navigate
        to={redirectTo}
        state={{ from: location }}
        replace
      />
    );
  }
  return <Outlet />;
}
