import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  WebAuthnError,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/browser";

export type PasskeyOutcome<T> =
  | { ok: true; credential: T }
  | { ok: false; cancelled: boolean; message: string };

export function isWebAuthnCancelError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const err = error as {
    name?: string;
    code?: string;
    cause?: { name?: string };
    message?: string;
  };

  if (err.name === "NotAllowedError" || err.name === "AbortError") {
    return true;
  }

  if (
    err instanceof WebAuthnError &&
    (err.code === "ERROR_CEREMONY_ABORTED" ||
      err.cause?.name === "NotAllowedError" ||
      err.cause?.name === "AbortError")
  ) {
    return true;
  }

  if (
    err.code === "ERROR_CEREMONY_ABORTED" ||
    err.cause?.name === "NotAllowedError" ||
    err.cause?.name === "AbortError"
  ) {
    return true;
  }

  return false;
}

export async function runPasskeyRegistration(
  optionsJSON: PublicKeyCredentialCreationOptionsJSON
): Promise<PasskeyOutcome<RegistrationResponseJSON>> {
  if (!browserSupportsWebAuthn()) {
    return {
      ok: false,
      cancelled: false,
      message: "当前浏览器或当前访问环境（需 HTTPS 或 localhost）不支持 Passkey",
    };
  }

  try {
    const credential = await startRegistration({ optionsJSON });
    return { ok: true, credential };
  } catch (err) {
    if (isWebAuthnCancelError(err)) {
      return {
        ok: false,
        cancelled: true,
        message: "已取消，或浏览器不允许使用 Passkey",
      };
    }
    const detail =
      err instanceof Error && err.message
        ? err.message
        : "Passkey 注册失败，请重试";
    return {
      ok: false,
      cancelled: false,
      message: detail,
    };
  }
}

export async function runPasskeyAuthentication(
  optionsJSON: PublicKeyCredentialRequestOptionsJSON
): Promise<PasskeyOutcome<AuthenticationResponseJSON>> {
  if (!browserSupportsWebAuthn()) {
    return {
      ok: false,
      cancelled: false,
      message: "当前浏览器或当前访问环境（需 HTTPS 或 localhost）不支持 Passkey",
    };
  }

  try {
    const credential = await startAuthentication({ optionsJSON });
    return { ok: true, credential };
  } catch (err) {
    if (isWebAuthnCancelError(err)) {
      return {
        ok: false,
        cancelled: true,
        message: "已取消，或浏览器不允许使用 Passkey",
      };
    }
    const detail =
      err instanceof Error && err.message
        ? err.message
        : "Passkey 验证失败，请重试";
    return {
      ok: false,
      cancelled: false,
      message: detail,
    };
  }
}
