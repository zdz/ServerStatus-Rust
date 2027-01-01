import { createSignal, For, onSettled, Show } from "solid-js";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@ui-sdk/solid/alert-dialog";
import {
  AlertCircleIcon,
  CheckCircleIcon,
  KeyRoundIcon,
  PlusIcon,
  RefreshIcon,
  TrashIcon,
} from "../components/Icons";
import Loader from "../components/loader";
import { formatDateTime } from "../components/utils";
import {
  AdminApiError,
  deletePasskey,
  finishPasskeyRegister,
  listPasskeys,
  startPasskeyRegister,
} from "./api";
import { runPasskeyRegistration } from "./passkey";
import type { PasskeyItem } from "./types";

function formatTimestamp(ts: number | null): string {
  if (!ts || ts <= 0) {
    return "从未使用";
  }
  return formatDateTime(new Date(ts * 1000));
}

export function AdminPasskeysPanel(props: { onUnauthorized: () => void }) {
  const [items, setItems] = createSignal<PasskeyItem[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [newName, setNewName] = createSignal("");
  const [registering, setRegistering] = createSignal(false);
  const [deletingId, setDeletingId] = createSignal<string | null>(null);
  const [pendingDelete, setPendingDelete] = createSignal<PasskeyItem | null>(
    null
  );
  const [error, setError] = createSignal<string | null>(null);
  const [notice, setNotice] = createSignal<string | null>(null);
  const [success, setSuccess] = createSignal<string | null>(null);

  const load = async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const list = await listPasskeys(props.onUnauthorized, signal);
      setItems(Array.isArray(list) ? list : []);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setError(
        err instanceof AdminApiError ? err.message : "加载 Passkey 列表失败"
      );
    } finally {
      setLoading(false);
    }
  };

  onSettled(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  });

  const handleRegister = async (event: SubmitEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setSuccess(null);

    const name = newName().trim();
    if (!name) {
      setError("请输入 Passkey 名称");
      return;
    }

    setRegistering(true);
    try {
      const startRes = await startPasskeyRegister(name, props.onUnauthorized);
      const outcome = await runPasskeyRegistration(startRes.options.publicKey);
      if (!outcome.ok) {
        if (outcome.cancelled) {
          setNotice(outcome.message);
        } else {
          setError(outcome.message);
        }
        return;
      }

      const created = await finishPasskeyRegister(
        startRes.challenge_id,
        outcome.credential,
        props.onUnauthorized
      );
      setItems((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      setNewName("");
      setSuccess(`已添加 Passkey「${created.name}」`);
    } catch (err) {
      if (err instanceof AdminApiError) {
        setError(err.message);
      } else {
        setError("添加 Passkey 失败，请重试");
      }
    } finally {
      setRegistering(false);
    }
  };

  const confirmDelete = async () => {
    const target = pendingDelete();
    if (!target) return;
    setPendingDelete(null);
    setError(null);
    setNotice(null);
    setSuccess(null);
    setDeletingId(target.id);

    try {
      await deletePasskey(target.id, props.onUnauthorized);
      setItems((prev) => prev.filter((item) => item.id !== target.id));
      setSuccess(`已删除 Passkey「${target.name}」`);
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "删除失败，请重试");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div class="space-y-4">
      <div class="rounded-lg border border-[#d0d7de] bg-white p-4 dark:border-[#30363d] dark:bg-[#161b22]">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
              添加新 Passkey
            </h3>
            <p class="text-xs text-[#57606a] dark:text-[#8b949e]">
              绑定本机生物识别或安全密钥后，可在登录页免密登录
            </p>
          </div>
          <button
            type="button"
            disabled={loading()}
            onClick={() => void load()}
            class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[#d0d7de] bg-transparent px-2.5 text-xs font-medium text-[#1f2328] transition-colors hover:bg-[#e8ecf0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:opacity-60 dark:border-[#30363d] dark:text-[#e6edf3] dark:hover:bg-[#0d1117] dark:focus-visible:outline-[#4ade80]"
          >
            <RefreshIcon
              class={`h-3.5 w-3.5${loading() ? " animate-spin" : ""}`}
            />
            <span>刷新</span>
          </button>
        </div>

        <form
          onSubmit={handleRegister}
          class="flex flex-col gap-2.5 sm:flex-row"
        >
          <input
            type="text"
            value={newName()}
            disabled={registering()}
            onInput={(e) => setNewName(e.currentTarget.value)}
            placeholder="例如：MacBook Touch ID / YubiKey"
            aria-label="Passkey 名称"
            class="h-9 flex-1 rounded-md border border-[#d0d7de] bg-[#f6f8fa] px-3 text-sm text-[#1f2328] placeholder-[#6e7781] transition-colors focus:border-emerald-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/30 disabled:opacity-60 dark:border-[#30363d] dark:bg-[#0d1117] dark:text-[#e6edf3] dark:placeholder-[#6e7681] dark:focus:border-[#4ade80] dark:focus-visible:ring-[#4ade80]/30"
          />
          <button
            type="submit"
            disabled={registering()}
            class="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[#0e857a] px-4 text-sm font-medium text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0e857a] disabled:cursor-not-allowed disabled:opacity-60 dark:focus-visible:outline-[#4ade80]"
          >
            <PlusIcon class="h-4 w-4" />
            <span>{registering() ? "等待验证..." : "添加 Passkey"}</span>
          </button>
        </form>
      </div>

      <Show when={notice()}>
        {(msg) => (
          <div
            role="status"
            class="flex items-start gap-2 rounded-md border border-[#d0d7de] bg-white px-3 py-2 text-xs text-[#57606a] dark:border-[#30363d] dark:bg-[#161b22] dark:text-[#8b949e]"
          >
            <AlertCircleIcon class="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{msg()}</span>
          </div>
        )}
      </Show>

      <Show when={success()}>
        {(msg) => (
          <div
            role="status"
            class="flex items-start gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-[#4ade80]"
          >
            <CheckCircleIcon class="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{msg()}</span>
          </div>
        )}
      </Show>

      <Show when={error()}>
        {(msg) => (
          <div
            role="alert"
            class="flex items-start gap-2 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
          >
            <AlertCircleIcon class="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{msg()}</span>
          </div>
        )}
      </Show>

      <Show
        when={!loading() || items().length > 0}
        fallback={
          <div class="flex justify-center py-10">
            <Loader />
          </div>
        }
      >
        <Show
          when={items().length > 0}
          fallback={
            <div class="rounded-lg border border-[#d0d7de] py-10 text-center text-sm text-[#57606a] dark:border-[#30363d] dark:text-[#8b949e]">
              暂未绑定任何 Passkey
            </div>
          }
        >
          <div class="overflow-x-auto rounded-lg border border-[#d0d7de] bg-white dark:border-[#30363d] dark:bg-[#161b22]">
            <table class="w-full min-w-[540px] border-collapse text-left text-[13px] tabular-nums">
              <thead>
                <tr class="h-9 border-b border-[#d0d7de] text-xs font-medium text-[#57606a] dark:border-[#30363d] dark:text-[#8b949e]">
                  <th scope="col" class="px-4">
                    名称
                  </th>
                  <th scope="col" class="px-3">
                    创建时间
                  </th>
                  <th scope="col" class="px-3">
                    最近使用
                  </th>
                  <th scope="col" class="px-4 text-right">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody>
                <For each={items()}>
                  {(item) => (
                    <tr class="border-t border-[#d0d7de]/60 first:border-t-0 dark:border-[#30363d]/60">
                      <td class="px-4 py-3">
                        <div class="flex items-center gap-2">
                          <KeyRoundIcon class="h-4 w-4 shrink-0 text-[#57606a] dark:text-[#8b949e]" />
                          <div class="min-w-0">
                            <div class="font-medium text-[#1f2328] dark:text-[#e6edf3]">
                              {item.name}
                            </div>
                            <div class="max-w-[200px] truncate font-mono text-[11px] text-[#57606a] dark:text-[#8b949e]">
                              {item.id}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td class="whitespace-nowrap px-3 py-3 font-mono text-xs text-[#57606a] dark:text-[#8b949e]">
                        {formatTimestamp(item.created_at)}
                      </td>
                      <td class="whitespace-nowrap px-3 py-3 font-mono text-xs text-[#57606a] dark:text-[#8b949e]">
                        {formatTimestamp(item.last_used_at)}
                      </td>
                      <td class="whitespace-nowrap px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={deletingId() === item.id}
                          onClick={() => setPendingDelete(item)}
                          class="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-rose-500/30 px-2.5 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-500/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500 disabled:opacity-50 dark:text-rose-300"
                        >
                          <TrashIcon class="h-3.5 w-3.5" />
                          <span>
                            {deletingId() === item.id ? "删除中..." : "删除"}
                          </span>
                        </button>
                      </td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        </Show>
      </Show>

      <AlertDialog
        open={pendingDelete() !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <AlertDialogBackdrop class="fixed inset-0 bg-black/55 backdrop-blur-[1px]" />
        <AlertDialogContent class="fixed left-1/2 top-1/2 w-[calc(100vw-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-lg border border-[#d0d7de] bg-white p-5 shadow-xl dark:border-[#30363d] dark:bg-[#161b22]">
          <AlertDialogTitle class="text-base font-semibold text-[#1f2328] dark:text-[#e6edf3]">
            删除 Passkey？
          </AlertDialogTitle>
          <AlertDialogDescription class="mt-2 text-xs leading-5 text-[#57606a] dark:text-[#8b949e]">
            确认删除「{pendingDelete()?.name ?? ""}」？删除后将无法继续使用该
            Passkey 登录管理后台。
          </AlertDialogDescription>
          <div class="mt-5 flex justify-end gap-2">
            <AlertDialogClose class="inline-flex h-8 cursor-pointer items-center rounded-md border border-[#d0d7de] bg-transparent px-3 text-xs font-medium text-[#1f2328] transition-colors hover:bg-[#f6f8fa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:border-[#30363d] dark:text-[#e6edf3] dark:hover:bg-[#0d1117]">
              取消
            </AlertDialogClose>
            <AlertDialogClose
              value="confirm"
              onClick={() => void confirmDelete()}
              class="inline-flex h-8 cursor-pointer items-center rounded-md bg-[#da3633] px-3 text-xs font-medium text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#da3633]"
            >
              确认删除
            </AlertDialogClose>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
