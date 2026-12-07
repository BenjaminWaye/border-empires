import { COSMETICS_CLIENT_MESSAGE_SCHEMAS } from "./cosmetics-messages.js";
import { SetTownFocusMessageSchema } from "../town-focus/town-focus-messages.js";
import { AI_ENVOY_CLIENT_MESSAGE_SCHEMAS } from "../ai-envoy/ai-envoy.js";
import { HOUSE_THREAD_CLIENT_MESSAGE_SCHEMAS } from "../house-threads/house-thread-messages.js";
import { HOUSE_SAFETY_CLIENT_MESSAGE_SCHEMAS } from "../house-threads/house-safety.js";

// Client message schemas defined beside messages.ts, which is at the
// file-line limit, gathered here for ClientMessageSchema's union.
export const EXTENSION_CLIENT_MESSAGE_SCHEMAS = [
  ...COSMETICS_CLIENT_MESSAGE_SCHEMAS,
  SetTownFocusMessageSchema,
  ...AI_ENVOY_CLIENT_MESSAGE_SCHEMAS,
  ...HOUSE_THREAD_CLIENT_MESSAGE_SCHEMAS,
  ...HOUSE_SAFETY_CLIENT_MESSAGE_SCHEMAS
] as const;
