import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { MESSAGES } from "./index.ts";

test("every text the listing screens ask for exists", () => {
  const files = [
    "app/create-listing/index.tsx", "app/listing/[id].tsx", "app/owner-dashboard.tsx",
    "lib/i18n/LanguagePicker.tsx", "lib/ai/consent.ts", "lib/ai/service.ts", "lib/listings/interview.ts", "lib/listings/presentation.ts",
    "lib/supabase/listings.ts", "lib/supabase/writeErrors.ts",
    ...["components/listing", "components/listings"].flatMap((dir) => readdirSync(dir).map((f) => `${dir}/${f}`)),
  ];
  // Any quoted dotted word whose first part is one a message key starts with.
  const families = new Set(Object.keys(MESSAGES.en).map((k) => k.split(".")[0]));
  for (const file of files) {
    for (const [, key] of readFileSync(file, "utf8").matchAll(/"([a-zA-Z0-9]+(?:\.[a-zA-Z0-9_]+)+)"/g)) {
      if (families.has(key.split(".")[0])) assert.ok(MESSAGES.en[key], `${file}: ${key}`);
    }
  }
});
