// Keeps RevenueCat in step with who is signed in. Renders nothing.
import { useEffect } from "react";
import { useSession } from "../../lib/auth/session";
import { forgetBuyer, identifyBuyer } from "../../lib/billing/purchases";

export function PurchasesBridge() {
  const session = useSession();
  const userId = session.status === "signedIn" ? session.userId : null;

  useEffect(() => {
    if (session.status === "loading") return;
    if (userId) void identifyBuyer(userId);
    else void forgetBuyer();
  }, [session.status, userId]);

  return null;
}
