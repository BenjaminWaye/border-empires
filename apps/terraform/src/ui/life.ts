/** Where each life project shows on the map, and what to say when it arrives. */
export const LIFE: Readonly<Record<string, { readonly where: "sea" | "wood" | "meadow"; readonly now: string; readonly later: string }>> = {
  "great-fish": { where: "sea", now: "Great fish leap in your nearest sea", later: "The fish wait for a sea" },
  songbirds: { where: "wood", now: "Songbirds settle in your forests", later: "The birds will come when you plant a forest" },
  "old-growth": { where: "wood", now: "Ancient trees rise over your forests", later: "Ancient trees will rise when you plant a forest" },
  herds: { where: "meadow", now: "Herds graze your open land", later: "Herds will come to your open land" },
  pollinators: { where: "meadow", now: "Flowers open across your open land", later: "Flowers will open on your open land" }
};
