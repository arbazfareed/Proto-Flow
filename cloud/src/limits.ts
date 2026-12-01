/** Credit amounts, size limits, id patterns and request checks shared by the cloud routes. */
import { MAX_CODE_EXPORT_PROJECT_BYTES } from "./codeExport";

export interface AnonymousRequest {
  deviceId: string;
  installId: string;
}

export const STARTER_CREDITS = 50;

export const DAILY_CREDITS = 20;

export const MAX_WALLET_BALANCE = 100;

export const MAX_CATCH_UP_CREDITS = 60;

export const IP_ABUSE_IDENTITY_THRESHOLD = 5;

export const DAILY_WINDOW_DAYS = 1;

export const TOKEN_LIFETIME_SECONDS = 24 * 60 * 60;

export const MAX_ACTION_BODY_BYTES = 64 * 1024;

export const MAX_CODE_EXPORT_REQUEST_BYTES = 2 * MAX_CODE_EXPORT_PROJECT_BYTES + 64 * 1024;

export const MAX_COLLABORATION_PROJECT_BYTES = 10 * 1024 * 1024;

export const COLLABORATION_ID_PATTERN = /^[A-Za-z0-9_-]{24}$/;

export const DEVICE_ID_PATTERN = /^[a-f\d]{64}$/i;

export const INSTALL_ID_PATTERN =
  /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;

export const UUID_PATTERN =
  /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;

export const METERED_ACTION_COSTS = {
  ai_interaction_generator: 1,
  collaboration_session: 1,
  cloud_preview_publish: 2,
  react_tailwind_code_export: 3,
} as const;

export type MeteredActionType = keyof typeof METERED_ACTION_COSTS;

export interface MeteredActionRequest {
  type: MeteredActionType;
  payload: Record<string, unknown>;
}

export function isMeteredActionRequest(value: unknown): value is MeteredActionRequest {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const request = value as Partial<MeteredActionRequest>;
  const keys = Object.keys(value);
  return (
    keys.length === 2 &&
    keys.includes("type") &&
    keys.includes("payload") &&
    typeof request.type === "string" &&
    Object.hasOwn(METERED_ACTION_COSTS, request.type) &&
    typeof request.payload === "object" &&
    request.payload !== null &&
    !Array.isArray(request.payload)
  );
}

export function isAnonymousRequest(value: unknown): value is AnonymousRequest {
  if (typeof value !== "object" || value === null) return false;
  const request = value as Partial<AnonymousRequest>;
  return (
    typeof request.deviceId === "string" &&
    DEVICE_ID_PATTERN.test(request.deviceId) &&
    typeof request.installId === "string" &&
    INSTALL_ID_PATTERN.test(request.installId)
  );
}

export const LEDGER_REASONS = new Set([
  "starter_grant",
  "daily_refill",
  "sign_in_bonus",
  "account_merge_cap",
  "action:ai_generate",
  "action:cloud_publish",
  "action:code_export",
  "admin_adjust",
]);
