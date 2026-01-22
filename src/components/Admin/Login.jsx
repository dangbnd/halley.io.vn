import React, { useState } from "react";

export default function Login() {
  const [u, setU] = useState("");
  const [p, setP] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setErr("");
    setLoading(true);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: u, password: p }),
        credentials: "include",
      });
      if (!res.ok) {
        const msg = (await res.json().catch(() => null))?.error;
        throw new Error(msg || "Sai tài khoản hoặc mật khẩu");
      }

      // Server sets httpOnly cookie. Just reload to enter admin.
      window.location.reload();
    } catch (e2) {
      setErr(String(e2?.message || "Đăng nhập thất bại"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6 bg-gray-50">
      <form onSubmit={submit} className="w-full max-w-sm bg-white border rounded-2xl p-6 space-y-4">
        <h1 className="text-lg font-semibold text-center">Đăng nhập Admin</h1>
        {err && <div className="text-sm text-red-600">{err}</div>}
        <div>
          <div className="text-sm mb-1">Tài khoản</div>
          <input
            className="w-full border rounded-lg px-3 py-2"
            value={u}
            onChange={(e) => setU(e.target.value)}
            placeholder="halleybakery"
            autoComplete="username"
          />
        </div>
        <div>
          <div className="text-sm mb-1">Mật khẩu</div>
          <input
            className="w-full border rounded-lg px-3 py-2"
            type="password"
            value={p}
            onChange={(e) => setP(e.target.value)}
            placeholder="••••••••"
            autoComplete="current-password"
          />
        </div>
        <button
          disabled={loading}
          className={[
            "w-full rounded-xl py-2",
            loading ? "bg-gray-400 text-white" : "bg-black text-white",
          ].join(" ")}
        >
          {loading ? "Đang đăng nhập..." : "Đăng nhập"}
        </button>
        <div className="text-xs text-gray-500">
          * Tài khoản/mật khẩu được kiểm tra ở server (/api), không còn nằm trong frontend.
        </div>
      </form>
    </div>
  );
}
