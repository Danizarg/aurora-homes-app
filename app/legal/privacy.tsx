import { LegalScreenLayout } from "../../components/ui/LegalScreenLayout";

export default function PrivacyScreen() {
  return (
    <LegalScreenLayout
      title="Privacy Policy"
      url="https://www.zouza.ai/legal/privacy"
      paragraphs={[
        "Zouza keeps what you give it: your name and email, your listings and photos, your messages, viewing requests and saved homes.",
        "Your data is stored with Supabase in the EU. With your permission, what you say or type to Zouza and your listing details are sent to OpenAI to answer you. Listing photos are checked by OpenAI for content that isn’t allowed. You can switch this off in Profile.",
        "We do not sell personal data.",
        "You can delete your account and its data at any time from Profile, or write to info@zouza.ai.",
      ]}
    />
  );
}
