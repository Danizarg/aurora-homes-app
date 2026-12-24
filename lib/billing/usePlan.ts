// The plan the signed-in person has right now, from the database's plan_of(), which counts a plan
// bought in the app and one bought on the website alike. Free when signed out or offline.
import { useCallback, useEffect, useState } from "react";
import { useSession } from "../auth/session";
import { supabase } from "../supabase/client";
import { planIdFrom, type PlanId } from "./plans";

export function usePlan(): { plan: PlanId; loading: boolean; refresh: () => Promise<void> } {
  const session = useSession();
  const userId = session.status === "signedIn" ? session.userId : null;
  const [plan, setPlan] = useState<PlanId>("free");
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!supabase || !userId) {
      setPlan("free");
      setLoading(false);
      return;
    }
    const { data, error } = await supabase.rpc("plan_of", { person: userId });
    // On a failed lookup keep what we had: a dropped connection is not a downgrade.
    if (!error) setPlan(planIdFrom(data));
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { plan, loading, refresh };
}
