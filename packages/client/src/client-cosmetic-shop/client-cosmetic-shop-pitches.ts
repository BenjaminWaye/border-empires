// The story the Count's title and the Void Legion set are sold with, on their
// product pages (client-cosmetic-shop-detail.ts). Copy follows
// docs/lore/galactic-lore.md §2: a Count is a mark of standing at Court that
// commands nothing and wins nothing. Every picture has a still
// (packages/client/public/shop/), so a page never shows an empty frame while,
// or instead of, its live 3D picture drawing.
import type { ShopLivePreview } from "./client-cosmetic-shop-html.js";

/** A feature's picture: the still always, the live picture over it once it draws. */
export type PitchPicture = { src: string; alt: string; live?: ShopLivePreview };
export type PitchFeature = { heading: string; body: string; picture?: PitchPicture; roster?: true };

export type Pitch = {
  headline: string;
  subhead: string;
  lede: string;
  /** Shown big at the top of the product page. */
  hero: PitchPicture;
  features: readonly PitchFeature[];
  promise: string;
  cta: string;
  /** What the purchase box lists, in the pitch's own words. */
  items: readonly string[];
  /** Shown once the product is owned. */
  owned: { headline: string; body: string };
};

export const PITCHES: Readonly<Record<string, Pitch>> = {
  "title-count": {
    headline: "Rise to Count",
    subhead: "The Court has taken notice of your House.",
    lede: "Every House lands under a plain banner. A Count's House doesn't.",
    hero: { src: "/shop/look-flag-high-noble.webp", alt: "The gilded High-noble standard", live: "flag" },
    features: [
      {
        heading: "A gilded standard",
        body: "Your muster flag becomes a gold aureole round a gem in your colours, with gilded wings and streamers. Every rival who sees your army coming sees it.",
        picture: { src: "/shop/count-standard-compare.webp", alt: "A plain banner, then the gilded standard, on the map" }
      },
      {
        heading: "The Lancet guard",
        body: "Your ancillaries march in the long coats and hooded helms of a Court guard, carrying lancet carbines. Build a Titanium Weapons Factory and they wear titanium plate.",
        picture: { src: "/shop/count-guard-compare.webp", alt: "A standard ancillary beside a Lancet guard", live: "guard" }
      },
      {
        heading: "The title",
        body: "\"Count\" in gold before your House name, on every contest roster and on your House's public profile.",
        roster: true
      }
    ],
    promise: "Yours for good, in every contest. A mark of standing only: it commands nothing and wins nothing.",
    cta: "Become a Count",
    items: ["Gilded standard", "Lancet guard", "The title Count"],
    owned: { headline: "You are a Count", body: "Your House flies the gilded standard and fields the Lancet guard, in every contest." }
  },
  "set-void-legion": {
    headline: "The Void Legion",
    subhead: "One armour for everything your House fields.",
    lede: "Matte black plate, dark gunmetal and aether-cyan light, across your towns, your forts, your muster standard and your ancillaries. Every rival who meets your borders sees it.",
    hero: { src: "/shop/set-void-legion.webp", alt: "A Void Legion town, standard, squad and fort", live: "set-diorama" },
    features: [
      {
        heading: "Towns and forts",
        body: "Your towns rise in black armour lit by cyan windows. Every fort, from Palisade to Thunder Bastion, is plated and seamed with light, and keeps its shape, so a fort still reads as a fort.",
        picture: { src: "/shop/look-buildings-void-legion.webp", alt: "A Void Legion town and fort" }
      },
      {
        heading: "The Void Legion standard",
        body: "Black side bands traced with aether circuitry, a dark gunmetal crossbar, and a plinth ringed in cyan light. Your House colour stays on the field, where everyone looks for it.",
        picture: { src: "/shop/look-flag-void-legion.webp", alt: "The Void Legion standard", live: "set-flags" }
      },
      {
        heading: "Void plate ancillaries",
        body: "Your ancillaries march as Void Legion troopers: matte black plate, aether-cyan visor and lights, energy rifles.",
        picture: { src: "/shop/look-ancillaries-void-plate.webp", alt: "Three Void plate troopers" }
      }
    ],
    promise: "Yours for good, in every contest. Looks only: it changes nothing about how your House plays.",
    cta: "Raise the Void Legion",
    items: ["Void Legion standard", "Void plate ancillaries", "Void Legion buildings"],
    owned: { headline: "The Void Legion is yours", body: "Choose which pieces your House shows in Settings, Account." }
  }
};
