import { unstable_cache } from "next/cache";
import { getArcMainnetProtocolVolume } from "@/lib/protocol-volume";
import { AnalyticsClient } from "@/components/analytics/analytics-client";

export const dynamic = "force-dynamic";

const getCachedProtocolVolume = unstable_cache(
  async () => getArcMainnetProtocolVolume({ fast: true }).catch(() => null),
  ["protocol-volume-ssr"],
  { revalidate: 10, tags: ["protocol-volume"] },
);

export default async function AnalyticsPage() {
  const initialProtocolVolume = await getCachedProtocolVolume();
  return <AnalyticsClient initialProtocolVolume={initialProtocolVolume} />;
}
