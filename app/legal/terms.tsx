import { LegalScreenLayout } from "../../components/ui/LegalScreenLayout";

export default function TermsScreen() {
  return (
    <LegalScreenLayout
      title="Terms of Service"
      url="https://www.zouza.ai/legal/terms"
      paragraphs={[
        "Zouza is a marketplace for homes. Agreements, viewings and payments happen directly between owners and tenants or buyers; Zouza is not a party to them.",
        "You must be 18 or older. Only list a home you own or are allowed to rent out or sell, with photos and text you have the right to use.",
        "There is no tolerance for objectionable content or abusive users. You can report any listing or person and block anyone. We review reports within 24 hours and remove content or ban accounts that break the terms.",
        "Zouza, the assistant, is an AI. What she writes can be wrong, so check important facts with the owner.",
      ]}
    />
  );
}
