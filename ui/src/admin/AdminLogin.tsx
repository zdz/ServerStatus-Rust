import { createSignal, onSettled, Show } from "solid-js";
import {
  AlertCircleIcon,
  FingerprintIcon,
  LockIcon,
} from "../components/Icons";
import {
  AdminApiError,
  finishPasskeyLogin,
  getPasskeyStatus,
  loginWithPassword,
  setStoredToken,
  startPasskeyLogin,
} from "./api";
import { runPasskeyAuthentication } from "./passkey";

interface AdminLoginProps {
  initialNotice?: string | null;
  onSuccess: (token: string) => void;
}

export function AdminLogin(props: AdminLoginProps) {
  const [username, setUsername] = createSignal("");
  const [password, setPassword] = createSignal("");
  const [submitting, setSubmitting] = createSignal(false);
  const [passkeyEnabled, setPasskeyEnabled] = createSignal(false);
  const [passkeyBusy, setPasskeyBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [notice, setNotice] = createSignal<string | null>(
    props.initialNotice ?? null
  );

  onSettled(() => {
    const controller = new AbortController();
    void getPasskeyStatus(controller.signal)
      .then((res) => {
        setPasskeyEnabled(Boolean(res?.enabled));
      })
      .catch(() => {
        setPasskeyEnabled(false);
      });
    return () => controller.abort();
  });

  const handlePasswordSubmit = async (event: SubmitEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);

    const u = username().trim();
    const p = password();
    if (!u || !p) {
      setError("请输入用户名和密码");
      return;
    }

    setSubmitting(true);
    try {
      const res = await loginWithPassword(u, p);
      setStoredToken(res.access_token);
      props.onSuccess(res.access_token);
    } catch (err) {
      if (err instanceof AdminApiError) {
        setError(err.message);
      } else {
        setError("登录失败，请稍后重试");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasskeyLogin = async () => {
    setError(null);
    setNotice(null);
    setPasskeyBusy(true);
    try {
      const startRes = await startPasskeyLogin();
      const outcome = await runPasskeyAuthentication(
        startRes.options.publicKey
      );
      if (!outcome.ok) {
        if (outcome.cancelled) {
          setNotice(outcome.message);
        } else {
          setError(outcome.message);
        }
        return;
      }

      const finishRes = await finishPasskeyLogin(
        startRes.challenge_id,
        outcome.credential
      );
      setStoredToken(finishRes.access_token);
      props.onSuccess(finishRes.access_token);
    } catch (err) {
      if (err instanceof AdminApiError) {
        setError(err.message);
      } else {
        setError("Passkey 登录失败，请重试");
      }
    } finally {
      setPasskeyBusy(false);
    }
  };

  const busy = () => submitting() || passkeyBusy();

  return (
    <div class="mx-auto mt-8 w-full max-w-sm sm:mt-16">
      <div class="rounded-lg border border-[#d0d7de] bg-white p-6 shadow-xs dark:border-[#30363d] dark:bg-[#161b22]">
        <div class="mb-5 flex items-center gap-2.5">
          <div class="flex h-9 w-9 items-center justify-center rounded-md bg-emerald-500/12 text-emerald-700 dark:bg-[#3bd672]/15 dark:text-[#4ade80]">
            <LockIcon class="h-4 w-4" />
          </div>
          <div>
            <h2 class="text-base font-semibold text-[#1f2328] dark:text-[#e6edf3]">
              管理后台登录
            </h2>
            <p class="text-xs text-[#57606a] dark:text-[#8b949e]">
              请使用管理员账号或 Passkey 验证身份
            </p>
          </div>
        </div>

        <Show when={notice()}>
          {(msg) => (
            <div
              role="status"
              class="mb-4 flex items-start gap-2 rounded-md border border-[#d0d7de] bg-[#f6f8fa] px-3 py-2 text-xs text-[#57606a] dark:border-[#30363d] dark:bg-[#0d1117] dark:text-[#8b949e]"
            >
              <AlertCircleIcon class="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{msg()}</span>
            </div>
          )}
        </Show>

        <Show when={error()}>
          {(msg) => (
            <div
              role="alert"
              class="mb-4 flex items-start gap-2 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircleIcon class="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{msg()}</span>
            </div>
          )}
        </Show>

        <form onSubmit={handlePasswordSubmit} class="space-y-3.5">
          <div>
            <label
              for="admin-username"
              class="mb-1 block text-xs font-medium text-[#57606a] dark:text-[#8b949e]"
            >
              用户名
            </label>
            <input
              id="admin-username"
              name="username"
              type="text"
              autocomplete="username"
              required
              disabled={busy()}
              value={username()}
              onInput={(e) => setUsername(e.currentTarget.value)}
              placeholder="admin"
              class="h-9 w-full rounded-md border border-[#d0d7de] bg-[#f6f8fa] px-3 text-sm text-[#1f2328] placeholder-[#6e7781] transition-colors focus:border-emerald-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/30 disabled:opacity-60 dark:border-[#30363d] dark:bg-[#0d1117] dark:text-[#e6edf3] dark:placeholder-[#6e7681] dark:focus:border-[#4ade80] dark:focus-visible:ring-[#4ade80]/30"
            />
          </div>

          <div>
            <label
              for="admin-password"
              class="mb-1 block text-xs font-medium text-[#57606a] dark:text-[#8b949e]"
            >
              密码
            </label>
            <input
              id="admin-password"
              name="password"
              type="password"
              autocomplete="current-password"
              required
              disabled={busy()}
              value={password()}
              onInput={(e) => setPassword(e.currentTarget.value)}
              placeholder="••••••••"
              class="h-9 w-full rounded-md border border-[#d0d7de] bg-[#f6f8fa] px-3 text-sm text-[#1f2328] placeholder-[#6e7781] transition-colors focus:border-emerald-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/30 disabled:opacity-60 dark:border-[#30363d] dark:bg-[#0d1117] dark:text-[#e6edf3] dark:placeholder-[#6e7681] dark:focus:border-[#4ade80] dark:focus-visible:ring-[#4ade80]/30"
            />
          </div>

          <button
            type="submit"
            disabled={busy()}
            class="inline-flex h-9 w-full cursor-pointer items-center justify-center rounded-md bg-[#0e857a] px-4 text-sm font-medium text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0e857a] disabled:cursor-not-allowed disabled:opacity-60 dark:focus-visible:outline-[#4ade80]"
          >
            {submitting() ? "登录中..." : "登录"}
          </button>
        </form>

        <Show when={passkeyEnabled()}>
          <div class="my-4 flex items-center gap-3 text-xs text-[#57606a] dark:text-[#8b949e]">
            <div class="h-px flex-1 bg-[#d0d7de] dark:bg-[#30363d]" />
            <span>或</span>
            <div class="h-px flex-1 bg-[#d0d7de] dark:bg-[#30363d]" />
          </div>

          <button
            type="button"
            disabled={busy()}
            onClick={handlePasskeyLogin}
            class="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-[#d0d7de] bg-transparent px-4 text-sm font-medium text-[#1f2328] transition-colors hover:bg-[#f6f8fa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#30363d] dark:text-[#e6edf3] dark:hover:bg-[#0d1117] dark:focus-visible:outline-[#4ade80]"
          >
            <FingerprintIcon class="h-4 w-4 text-emerald-600 dark:text-[#4ade80]" />
            <span>{passkeyBusy() ? "等待验证..." : "使用 Passkey 登录"}</span>
          </button>
        </Show>
      </div>
    </div>
  );
}
