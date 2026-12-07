// The confirmation of a cosmetic purchase: the confirmation on a durable
// medium that Terms of Sale section 7a promises and Art. 16(m) of Directive
// 2011/83/EU requires before delivery ends the right to withdraw. It restates
// the purchase and the request made at checkout word for word and carries the
// Terms of Sale as an attachment. The cosmetic is handed over only once this
// email has been sent (cosmetic-shop-reconciler.ts).
import { COSMETIC_PRICE_FACTS, cosmeticDefinition, type CosmeticProduct } from "@border-empires/shared";

import { consentLines, formatMoney, formatTime, render, type RenderedEmail } from "../hosting-email/hosting-email-content.js";
import type { ConsentRecord } from "../hosting-store/hosting-store.js";

const contents = (product: CosmeticProduct): string => {
  const items = product.grants.map((id) => `the ${cosmeticDefinition(id)?.label ?? id}`);
  return [...items, ...(product.title ? [`the title of ${product.title}`] : [])].join(", ");
};

export const cosmeticConfirmationEmail = (
  appUrl: string,
  input: { orderId: string; product: CosmeticProduct; amountCents: number; currency: string; paidAt: number; consent: ConsentRecord }
): RenderedEmail =>
  render(appUrl, {
    subject: `Your purchase is confirmed: ${input.product.name}`,
    eyebrow: "Order confirmation",
    headline: "Thank you for your purchase",
    highlight: { label: "Paid", value: formatMoney(input.amountCents, input.currency) },
    body: [
      "This email confirms your purchase. Please keep it.",
      `What you bought: ${input.product.name} (order ${input.orderId}). It contains ${contents(input.product)}.`,
      `Price: ${formatMoney(input.amountCents, input.currency)}, paid on ${formatTime(input.paidAt)}. ${COSMETIC_PRICE_FACTS}`,
      ...consentLines(input.consent),
      "Your right to withdraw (if you are a consumer in the EU, the EEA or the UK): as you asked, the item is added to your account now, and once it is you can no longer withdraw from this purchase. If it has not been added within 24 hours, you get the full price back. The attached Terms of Sale (section 7a) are what count.",
      "Choose when to show it in Settings, under Account."
    ],
    linkLabel: "Open Border Empires"
  });
