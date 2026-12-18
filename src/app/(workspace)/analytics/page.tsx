import { getArcMainnetProtocolVolume } from "@/lib/protocol-volume";
import { AnalyticsClient } from "@/components/analytics/analytics-client";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  const initialProtocolVolume = await getArcMainnetProtocolVolume({ fast: true }).catch(() => null);
  return <AnalyticsClient initialProtocolVolume={initialProtocolVolume} />;
}
