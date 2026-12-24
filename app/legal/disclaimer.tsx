import { LegalScreenLayout } from "../../components/ui/LegalScreenLayout";

export default function DisclaimerScreen() {
  return (
    <LegalScreenLayout
      title="Disclaimer"
      paragraphs={[
        "Zouza is an independent concept and is not affiliated with Airbnb, Idealista, ThinkSpain, Zillow, Booking, or any other rental or property platform.",
        "Zouza does not provide legal advice, payment processing, escrow, deposit management, rent guarantees, tax advice, or deposit custody.",
        "Zouza does not currently verify owners or homes. Listings carry what the owner provided, so check ownership, legal title and the facts that matter to you before you pay anything.",
        "AI-generated descriptions, FAQs and property assistant answers are produced automatically and may contain errors. Always verify details directly with the property owner before making decisions.",
        "Price breakdowns (rent, utilities and deposit) are estimates provided for transparency and do not constitute a binding offer.",
        "Use of Zouza is at your own discretion. Always conduct your own due diligence and consult qualified professionals for legal, financial, or tax matters.",
      ]}
    />
  );
}
