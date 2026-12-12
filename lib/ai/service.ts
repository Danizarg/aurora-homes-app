// The on-phone fallback for Suzi's writing and answers. The real model is reached through zouza.ai in `./suzi.ts`; the
// app never holds a provider key. Keep these functions: when the website
// can't be reached, they are what the user sees.
import type { AiGeneratedContent, FaqItem } from "../../types";

export type Positioning = "rent_long" | "rent_holiday" | "sale";

export interface ListingDraftInput {
  intent: "rent_out" | "sell";
  positioning?: Positioning;
  propertyType: string;
  city: string;
  addressArea: string;
  bedrooms: number;
  bathrooms: number;
  sizeM2: number;
  pool: boolean;
  seaView: boolean;
  garage: boolean;
  petsAllowed: boolean;
  furnished: boolean;
  terrace?: boolean;
  garden?: boolean;
  style?: string;
  modernisationLevel?: string;
  kitchenStyle?: string;
  priceMonthly?: number;
  priceSale?: number;
  utilitiesMonthly?: number;
  deposit?: number;
  ownerRules?: string;
  notes?: string;
  photoCount?: number;
}

function featureList(input: ListingDraftInput): string[] {
  const features: string[] = [
    `${input.bedrooms} bedroom${input.bedrooms === 1 ? "" : "s"}`,
    `${input.bathrooms} bathroom${input.bathrooms === 1 ? "" : "s"}`,
    `${input.sizeM2} m² of living space`,
  ];
  if (input.pool) features.push("Pool");
  if (input.seaView) features.push("Sea view");
  if (input.terrace) features.push("Terrace");
  if (input.garden) features.push("Garden");
  if (input.garage) features.push("Parking");
  if (input.petsAllowed) features.push("Pets allowed");
  if (input.furnished) features.push("Fully furnished");
  if (input.kitchenStyle) features.push(input.kitchenStyle);
  return features;
}

/** Only questions the owner's own answers settle. */
function buildFaq(input: ListingDraftInput): FaqItem[] {
  const faq: FaqItem[] = [
    { question: "Are pets allowed?", answer: input.petsAllowed ? "Yes, pets are allowed." : "No, pets are not allowed." },
    { question: "Is there parking?", answer: input.garage ? "Yes, parking is included." : "No parking is listed. Ask the owner about it." },
    { question: "Is it furnished?", answer: input.furnished ? "Yes, it is furnished." : "It isn't listed as furnished." },
  ];
  if (input.intent === "rent_out" && input.deposit) {
    faq.push({ question: "How much is the deposit?", answer: `The deposit is ${input.deposit.toLocaleString("en-GB")} €.` });
  }
  return faq;
}

function priceExplanation(input: ListingDraftInput): string {
  const money = (n: number) => `${n.toLocaleString("en-GB")} €`;
  if (input.intent === "sell") return `Asking price: ${money(input.priceSale ?? 0)}. Ask a local adviser about taxes and purchase costs.`;
  const lines = [`Monthly rent: ${money(input.priceMonthly ?? 0)}.`];
  if (input.utilitiesMonthly) lines.push(`Utilities: ${money(input.utilitiesMonthly)} a month.`);
  if (input.deposit) lines.push(`Deposit: ${money(input.deposit)}.`);
  lines.push("Zouza charges no fee.");
  return lines.join(" ");
}

/** The on-phone version of the listing, for when the server can't be reached. It adds no claims. */
export async function generateListingContent(
  input: ListingDraftInput
): Promise<AiGeneratedContent> {
  const locationLabel = input.addressArea === input.city ? input.city : `${input.addressArea}, ${input.city}`;
  const type = input.propertyType;
  const propertyLabel = type.charAt(0).toUpperCase() + type.slice(1);
  const rooms = `${input.bedrooms} bedroom${input.bedrooms === 1 ? "" : "s"} and ${input.bathrooms} bathroom${input.bathrooms === 1 ? "" : "s"}`;
  const extras = [
    input.pool && "a pool",
    input.seaView && "a sea view",
    input.terrace && "a terrace",
    input.garden && "a garden",
    input.garage && "parking",
  ].filter(Boolean) as string[];
  const has = extras.length ? ` It has ${extras.join(", ")}.` : "";
  const offer = input.intent === "sell" ? "for sale" : "to rent";

  return {
    id: `draft-${Date.now()}`,
    listing_id: "",
    title: `${propertyLabel} ${offer} in ${input.city}`,
    short_summary: `${propertyLabel} ${offer} in ${locationLabel}: ${rooms}, ${input.sizeM2} m².`,
    long_description: `This ${type} in ${locationLabel} is ${offer}. It has ${input.sizeM2} m², ${rooms}.${has}${
      input.furnished ? " It comes furnished." : ""
    }${input.notes ? ` ${input.notes}` : ""}`,
    feature_bullets: featureList(input),
    lifestyle_paragraph: "",
    location_paragraph: `Located in ${locationLabel}.`,
    ideal_profile: "",
    price_explanation: priceExplanation(input),
    faq: buildFaq(input),
    agent_knowledge_base: [
      `Location: ${locationLabel}`,
      `Bedrooms: ${input.bedrooms}, Bathrooms: ${input.bathrooms}, Size: ${input.sizeM2} m²`,
      `Pool: ${input.pool ? "yes" : "no"}, Sea view: ${input.seaView ? "yes" : "no"}, Parking: ${input.garage ? "yes" : "no"}, Terrace: ${input.terrace ? "yes" : "no"}, Garden: ${input.garden ? "yes" : "no"}`,
      `Pets allowed: ${input.petsAllowed ? "yes" : "no"}, Furnished: ${input.furnished ? "yes" : "no"}`,
      ...(input.ownerRules ? [`Owner rules: ${input.ownerRules}`] : []),
    ],
  };
}

/** The answer when the model can't be reached: the owner's FAQ, or an honest "ask them". */
export function answerAgentQuestion(question: string, faq: FaqItem[]): string {
  const normalized = question.toLowerCase();
  const match = faq.find((item) => {
    const keywords = item.question
      .toLowerCase()
      .replace(/[?]/g, "")
      .split(" ")
      .filter((w) => w.length > 4);
    return keywords.some((word) => normalized.includes(word));
  });
  return match ? match.answer : "I don't have that information. Send the owner a message to ask.";
}
