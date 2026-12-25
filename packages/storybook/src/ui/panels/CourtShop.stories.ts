// The Court (the web shop) in each state a buyer meets: the catalogue (with
// nothing, part of the Void Legion set, or everything owned), loading, a load
// error, a product's page, a checkout starting, a refused order, and the
// return from a paid checkout (still arriving, then owned). The shipped panel over a stub shop API.
import "@client/client-styles.js";
import type { Meta, StoryObj } from "@storybook/html-vite";
import type { ShopApi, ShopOrder } from "@client/client-cosmetic-shop/client-cosmetic-shop-api.js";
import { mountCosmeticShopPanel } from "@client/client-cosmetic-shop/client-cosmetic-shop-panel.js";
import { loadShopPreview } from "@client/client-cosmetic-shop/client-cosmetic-shop-preview-loader.js";

type Scene = "catalogue" | "partly-owned" | "owned" | "loading" | "load-error" | "confirm" | "pending" | "buy-error" | "paid-return" | "paid-owned" | "closed";
type Args = { scene: Scene; color: string; product: string; errorCode: string };

const PARTLY_OWNED = ["ancillaries-void-plate", "crest-comet", "flag-aether-circuit"];
const ALL_OWNED = ["flag-void-legion", "ancillaries-void-plate", "buildings-void-legion", "flag-high-noble", "ancillaries-lancet-guard"];

const ERROR_MESSAGES: Record<string, string> = {
  ALREADY_OWNED: "You already own this.",
  PAYMENT_UNAVAILABLE: "Payments are not available right now.",
  EMAIL_NOT_VERIFIED: "Verify your email first.",
  SALES_CLOSED: "The shop is closed."
};

const stubApi = (args: Args): ShopApi => {
  const paidOrders: ShopOrder[] =
    args.scene === "paid-return" ? [{ orderId: "o1", productId: args.product, state: "awaiting_payment", amountCents: 99 }]
      : args.scene === "paid-owned" ? [{ orderId: "o1", productId: args.product, state: "delivered", amountCents: 99 }] : [];
  return {
    load: () =>
      args.scene === "loading"
        ? new Promise(() => undefined)
        : Promise.resolve(
            args.scene === "load-error"
              ? { ok: false, code: "UNAVAILABLE", message: "Couldn't reach the shop. Try again." }
              : { ok: true, salesOpen: args.scene !== "closed", orders: paidOrders }
          ),
    buy: () =>
      args.scene === "pending"
        ? new Promise(() => undefined)
        : Promise.resolve({ ok: false, code: args.errorCode, message: ERROR_MESSAGES[args.errorCode] ?? "Payment could not be started. Nothing was charged." })
  };
};

const render = (args: Args): HTMLElement => {
  const root = document.createElement("div");
  root.style.minHeight = "100vh";
  for (const old of Array.from(document.querySelectorAll(".cosmetic-shop-panel"))) old.remove();
  const returning = args.scene === "paid-return" || args.scene === "paid-owned";
  // Back from Stripe Checkout, as its success URL says (stripe-cosmetic-checkout.ts).
  if (returning) window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}&shop=paid&order=o1`);
  const owned = args.scene === "owned" ? ALL_OWNED : args.scene === "partly-owned" ? PARTLY_OWNED : [];
  const shop = mountCosmeticShopPanel({
    api: stubApi(args),
    ownedCosmetics: () => owned,
    houseName: () => "House Vell",
    houseColor: () => args.color,
    mountLivePreview: (kind, slot, color) => {
      let live: { dispose: () => void } | undefined;
      void loadShopPreview(kind).then((mount) => { live = mount(slot, color); });
      return { dispose: () => live?.dispose() };
    },
    openLooks: () => {},
    navigate: () => {},
    pageIsLocal: true,
    whenAuthReady: async () => {}
  });
  const focus = args.scene === "confirm" || args.scene === "pending" || args.scene === "buy-error" ? args.product : undefined;
  if (!returning) {
    void shop.open(undefined, focus).then(() => {
      if (args.scene === "pending" || args.scene === "buy-error") {
        for (const box of Array.from(document.querySelectorAll<HTMLInputElement>("form.shop-buy input[type=checkbox]"))) box.checked = true;
        document.querySelector<HTMLFormElement>("form.shop-buy")?.requestSubmit();
      }
      document.body.dataset.shopReady = "1";
    });
  }
  return root;
};

const meta: Meta<Args> = {
  title: "UI/Panels/CourtShop",
  argTypes: {
    scene: { control: "select", options: ["catalogue", "partly-owned", "owned", "loading", "load-error", "confirm", "pending", "buy-error", "paid-return", "paid-owned", "closed"] },
    color: { control: "color" },
    product: { control: "text" },
    errorCode: { control: "select", options: Object.keys(ERROR_MESSAGES) }
  },
  args: { scene: "catalogue", color: "#d23c3c", product: "set-void-legion", errorCode: "ALREADY_OWNED" },
  render
};
export default meta;
export const Catalogue: StoryObj<Args> = {};
export const PartlyOwned: StoryObj<Args> = { args: { scene: "partly-owned" } };
export const Confirm: StoryObj<Args> = { args: { scene: "confirm" } };
export const BuyError: StoryObj<Args> = { args: { scene: "buy-error", errorCode: "PAYMENT_UNAVAILABLE" } };
