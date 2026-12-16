// The hosting subscription in "My sectors" (docs/hosting-subscriptions-plan.md, owner 2026-12-08; USD 5 since 2026-12-11): USD 5 a
// month to host a sector and to play in hosted ones. Subscribing and managing happen on Stripe's pages; this
// client never sees card details.
import type { HostingApi, HostingSubscriptionStatus } from "./client-hosted-sectors-api.js";
import { CHECKOUT_CONSENT, consentBoxesHtml, isAllowedCheckoutUrl, SUBSCRIPTION_PRICE_LABEL } from "./client-hosted-sector-order.js";

export { SUBSCRIPTION_PRICE_LABEL };
import type { StorageLike } from "./client-hosted-sector-session.js";

/** The consent boxes' scope in the panel (consentBoxesHtml). */
export const SUBSCRIPTION_CONSENT_SCOPE = "subscription";
/** An invite link opened without a subscription, kept so it can be accepted on the way back from Stripe. */
const PENDING_INVITE_KEY = "be-hosted-pending-invite";
const PENDING_HOST_KEY = "be-hosted-pending-host";

const dateLabel = (at: number): string => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** True when hosting and entering hosted sectors are open to this account. */
export const subscriptionAllowsHosting = (status: HostingSubscriptionStatus | undefined): boolean => !status?.enabled || status.active;

/** The subscription's line in "My sectors": nothing while the service still sells one-time sectors. */
export const subscriptionBlockHtml = (status: HostingSubscriptionStatus | undefined): string => {
  if (!status?.enabled) return "";
  if (status.active) {
    const when = status.cancelsAt !== undefined ? `Ends ${dateLabel(status.cancelsAt)}` : status.renewsAt !== undefined ? `Renews ${dateLabel(status.renewsAt)}` : "Active";
    return `
      <div class="hosted-subscription" data-hosting-subscription>
        <span class="hosted-sector-meta">Subscribed · ${when}</span>
        <button type="button" class="panel-btn" data-hosting-subscription-manage>Manage</button>
      </div>
      ${status.hostingFull ? `<p class="hosted-sector-note">Every hosting slot is in use. Try again later.</p>` : ""}`;
  }
  return `
    <div class="hosted-subscription" data-hosting-subscription>
      <p><strong>Hosted sectors · ${SUBSCRIPTION_PRICE_LABEL}</strong></p>
      <p class="hosted-sector-meta">Host your own sector and play in others. The Imperial Sector stays free.</p>
      ${consentBoxesHtml(SUBSCRIPTION_CONSENT_SCOPE)}
      <button type="button" class="panel-btn" data-hosting-subscription-start>Subscribe</button>
    </div>`;
};

/** Stripe's customer portal, checked before leaving like the payment page. */
export const isAllowedPortalUrl = (portalUrl: string, pageIsLocal: boolean): boolean => {
  try {
    const url = new URL(portalUrl);
    if (pageIsLocal) return url.protocol === "https:" || url.protocol === "http:";
    return url.protocol === "https:" && url.hostname === "billing.stripe.com";
  } catch {
    return false;
  }
};

/** The notice for a return from subscribing or managing (`?hosted=subscribed|subscription-cancelled|subscription`). */
export const subscriptionReturnNotice = (returned: string | null): string | undefined => {
  if (returned === "subscribed") return "Subscribed. Host a sector, or join one from an invite link.";
  if (returned === "subscription-cancelled") return "Subscribing was cancelled. Nothing was charged.";
  // Back from Stripe's page to manage the subscription: the list shows where it stands now.
  if (returned === "subscription") return "";
  return undefined;
};

type SessionStore = StorageLike | undefined;

export const rememberPendingInvite = (storage: SessionStore, code: string): void => {
  try { storage?.setItem(PENDING_INVITE_KEY, code); } catch { /* storage blocked: the player opens the link again */ }
};

/** The invite to accept after subscribing, taken off storage so it is tried once. */
export const takePendingInvite = (storage: SessionStore): string | undefined => {
  try {
    const code = storage?.getItem(PENDING_INVITE_KEY) ?? undefined;
    storage?.removeItem(PENDING_INVITE_KEY);
    return code || undefined;
  } catch {
    return undefined;
  }
};

/**
 * Hosting begun before subscribing (owner, 2026-12-11: after Stripe the player was left in the Imperial Sector
 * with a list, and the star they picked was lost). Kept for the way back: `starIndex` is the star picked on the
 * Sector Map, absent when the hosting service is to pick one.
 */
export const rememberPendingHost = (storage: SessionStore, starIndex?: number): void => {
  try { storage?.setItem(PENDING_HOST_KEY, starIndex === undefined ? "any" : String(starIndex)); } catch { /* storage blocked: the player presses Host again */ }
};

/** The hosting to resume after subscribing, taken off storage so it is resumed once. */
export const takePendingHost = (storage: SessionStore): { starIndex?: number } | undefined => {
  try {
    const value = storage?.getItem(PENDING_HOST_KEY) ?? undefined;
    storage?.removeItem(PENDING_HOST_KEY);
    if (!value) return undefined;
    const star = Number(value);
    return value !== "any" && Number.isInteger(star) && star >= 0 ? { starIndex: star } : {};
  } catch {
    return undefined;
  }
};

export type SubscriptionClickDeps = {
  api: Pick<HostingApi, "startSubscription" | "openSubscriptionPortal">;
  navigate: (path: string) => void;
  pageIsLocal: boolean;
  panel: HTMLElement | undefined;
  showError: (message: string) => void;
};

/** Subscribe and Manage in "My sectors". True when the click was one of them. */
export const handleSubscriptionClick = (target: Element, deps: SubscriptionClickDeps): boolean => {
  if (target.closest("[data-hosting-subscription-manage]")) {
    void (async () => {
      const opened = await deps.api.openSubscriptionPortal();
      if (!opened.ok) return deps.showError(opened.message);
      if (!isAllowedPortalUrl(opened.portalUrl, deps.pageIsLocal)) return deps.showError("The subscription page's address was not recognised, so it was not opened.");
      deps.navigate(opened.portalUrl);
    })();
    return true;
  }
  const start = target.closest<HTMLButtonElement>("[data-hosting-subscription-start]");
  if (!start) return false;
  const ticked = (attribute: string): boolean =>
    deps.panel?.querySelector<HTMLInputElement>(`[${attribute}="${SUBSCRIPTION_CONSENT_SCOPE}"]`)?.checked === true;
  if (!ticked("data-hosted-sector-consent-terms") || !ticked("data-hosted-sector-consent-early-start")) {
    deps.showError("Tick both boxes to subscribe.");
    return true;
  }
  if (start.disabled) return true;
  start.disabled = true;
  void (async () => {
    const started = await deps.api.startSubscription(CHECKOUT_CONSENT);
    start.disabled = false;
    if (!started.ok) return deps.showError(started.message);
    if (!isAllowedCheckoutUrl(started.checkoutUrl, deps.pageIsLocal)) return deps.showError("The payment page's address was not recognised, so it was not opened. Nothing was charged.");
    deps.navigate(started.checkoutUrl);
  })();
  return true;
};
