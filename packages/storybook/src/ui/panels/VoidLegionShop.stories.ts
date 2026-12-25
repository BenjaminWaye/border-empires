// The Court (the web shop) opened on the Void Legion set's page, with its live
// pictures: the shipped panel, over a stub shop API.
import "@client/client-styles.js";
import type { Meta, StoryObj } from "@storybook/html-vite";
import type { ShopApi } from "@client/client-cosmetic-shop/client-cosmetic-shop-api.js";
import { mountCosmeticShopPanel } from "@client/client-cosmetic-shop/client-cosmetic-shop-panel.js";
import { loadShopPreview } from "@client/client-cosmetic-shop/client-cosmetic-shop-preview-loader.js";

type Args = { color: string; owned: boolean; scroll: number };

const api: ShopApi = {
  load: async () => ({ ok: true, salesOpen: true, orders: [] }),
  buy: async () => ({ ok: false, code: "UNAVAILABLE", message: "Storybook: no payments." })
};

const render = (args: Args): HTMLElement => {
  const root = document.createElement("div");
  root.style.minHeight = "100vh";
  const shop = mountCosmeticShopPanel({
    api,
    ownedCosmetics: () => (args.owned ? ["flag-void-legion", "ancillaries-void-plate", "buildings-void-legion"] : []),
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
  void shop.open(undefined, "set-void-legion").then(() => {
    // `scroll` pixels down the set's page.
    const scroller = document.querySelector<HTMLElement>("[data-shop-scroll]");
    if (scroller) scroller.scrollTop = args.scroll;
    document.body.dataset.squadReady = "1";
  });
  return root;
};

const meta: Meta<Args> = {
  title: "UI/Panels/VoidLegionShop",
  argTypes: { color: { control: "color" }, owned: { control: "boolean" }, scroll: { control: { type: "range", min: 0, max: 1400, step: 20 } } },
  args: { color: "#d23c3c", owned: false, scroll: 0 },
  render
};
export default meta;
export const SetCard: StoryObj<Args> = {};
