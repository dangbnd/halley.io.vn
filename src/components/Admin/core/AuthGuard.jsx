import React, { useEffect, useMemo, useState } from "react";
import Login from "../Login.jsx";

const LEVEL = { viewer: 1, staff: 2, editor: 3, manager: 4, owner: 5 };

async function fetchMe() {
  const res = await fetch("/api/admin/me", { credentials: "include" });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`ME ${res.status}`);
  return res.json();
}

export default function AuthGuard({ minRole = "editor", children }) {
  const [state, setState] = useState(() => ({ loading: true, user: null, error: "" }));

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const data = await fetchMe();
        if (!alive) return;
        setState({ loading: false, user: data?.user || null, error: "" });
      } catch (e) {
        if (!alive) return;
        setState({ loading: false, user: null, error: String(e?.message || "Auth error") });
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const need = useMemo(() => LEVEL[minRole] ?? 3, [minRole]);
  const have = useMemo(() => LEVEL[state.user?.role] ?? 0, [state.user]);

  if (state.loading) {
    return <div className="p-6 text-sm text-gray-500">Đang kiểm tra quyền truy cập...</div>;
  }

  if (!state.user) {
    return <Login />;
  }

  if (have < need) {
    return (
      <div className="p-6 text-sm text-red-600">
        Không đủ quyền. Cần vai trò: <b>{minRole}</b>. Tài khoản hiện tại: <b>{state.user.role}</b>.
      </div>
    );
  }

  return <>{children}</>;
}
