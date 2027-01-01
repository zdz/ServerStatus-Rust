import { createSignal, Show } from "solid-js";
import { AdminDashboard } from "./AdminDashboard";
import { AdminLogin } from "./AdminLogin";
import { clearStoredToken, getStoredToken } from "./api";

export function AdminPage() {
  const [token, setToken] = createSignal<string | null>(getStoredToken());
  const [loginNotice, setLoginNotice] = createSignal<string | null>(null);

  const handleLoginSuccess = (nextToken: string) => {
    setLoginNotice(null);
    setToken(nextToken);
  };

  const handleLogout = () => {
    clearStoredToken();
    setLoginNotice("已退出登录");
    setToken(null);
  };

  const handleUnauthorized = () => {
    clearStoredToken();
    setLoginNotice("登录状态已失效，请重新登录");
    setToken(null);
  };

  return (
    <Show
      when={token()}
      fallback={
        <AdminLogin
          initialNotice={loginNotice()}
          onSuccess={handleLoginSuccess}
        />
      }
    >
      <AdminDashboard
        onLogout={handleLogout}
        onUnauthorized={handleUnauthorized}
      />
    </Show>
  );
}

export default AdminPage;
