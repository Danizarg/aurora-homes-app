import { useT } from "../../lib/i18n/native";
import { Choice, FormSection } from "./fields";

interface ListerChoiceProps {
  value: "owner" | "agent";
  onChange: (value: "owner" | "agent") => void;
  /** The home has passed checks that a change here would undo. */
  recheck?: boolean;
}

/** Whether the owner or an agent acting for them is listing the home. Shown to everyone who looks at it. */
export function ListerChoice({ value, onChange, recheck }: ListerChoiceProps) {
  const t = useT();
  return (
    <FormSection title={t("lister.label")} hint={recheck ? t("lister.resetNote") : undefined}>
      <Choice
        label={t("lister.label")}
        value={value}
        options={[
          { value: "owner", label: t("lister.owner") },
          { value: "agent", label: t("lister.agent") },
        ]}
        onChange={onChange}
      />
    </FormSection>
  );
}
