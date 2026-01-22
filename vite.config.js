import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// Simple mock auth middleware for local dev
const localAuthPlugin = (env) => ({
  name: "configure-server",
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url === "/api/admin/login" && req.method === "POST") {
        let body = "";
        req.on("data", (chunk) => (body += chunk));
        req.on("end", () => {
          try {
            const { username, password } = JSON.parse(body);
            // Check credentials from .env
            if (
              username === env.ADMIN_USER &&
              password === env.ADMIN_PASS
            ) {
              // Set a mock cookie
              res.setHeader(
                "Set-Cookie",
                `hb_admin=dev-token; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`
              );
              res.setHeader("Content-Type", "application/json");
              res.end(
                JSON.stringify({ ok: true, user: { username, role: env.ADMIN_ROLE || "owner" } })
              );
            } else {
              res.statusCode = 401;
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ ok: false, error: "Sai tài khoản hoặc mật khẩu (Local)" }));
            }
          } catch (e) {
            res.statusCode = 400;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ ok: false, error: "Bad Request" }));
          }
        });
        return;
      }

      if (req.url === "/api/admin/me" && req.method === "GET") {
        // Check cookie
        const cookie = req.headers.cookie || "";
        if (cookie.includes("hb_admin=dev-token")) {
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              ok: true,
              user: { username: env.ADMIN_USER, role: env.ADMIN_ROLE || "owner" },
            })
          );
        } else {
          res.statusCode = 401;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ ok: false, error: "Unauthorized (Local)" }));
        }
        return;
      }

      next();
    });
  },
});

export default defineConfig(({ mode }) => {
  // Load env file based on `mode` in the current working directory.
  // Set the third parameter to '' to load all env regardless of the `VITE_` prefix.
  const env = loadEnv(mode, process.cwd(), "");

  return {
    plugins: [react(), localAuthPlugin(env)],
    preview: {
      host: true,
      port: 4173,
      // an toàn: chỉ cho phép domain bạn dùng
      allowedHosts: ["preview.halleybakery.io.vn", "halleybakery.io.vn"],
      // hoặc mở rộng cho mọi host (ít an toàn):
      // allowedHosts: true,
    },
  };
});
