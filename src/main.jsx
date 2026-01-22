import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./index.css";
import ErrorBoundary from "./components/system/ErrorBoundary.jsx";
import AdminIndex from "./components/Admin/index.jsx";

function Root() {
  const path = window.location.pathname || "/";
  const inAdmin = path === "/admin" || path.startsWith("/admin/");

  // Admin is a real section (not just a login gate)
  if (inAdmin) return <AdminIndex />;

  return <App />;
}

createRoot(document.getElementById("root")).render(
  <ErrorBoundary>
    <Root />
  </ErrorBoundary>
);

// Do not expose full env to the client runtime.

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js"));
}
