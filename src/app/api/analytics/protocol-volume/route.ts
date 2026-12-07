import { NextResponse } from "next/server";
import { getArcMainnetProtocolVolume } from "@/lib/protocol-volume";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const summary = await getArcMainnetProtocolVolume();
    if (!summary) {
      return NextResponse.json({ configured: false, data: null }, { status: 200 });
    }
    return NextResponse.json({ configured: true, data: summary }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load protocol volume.";
    return NextResponse.json({ configured: true, data: null, error: message }, { status: 200 });
  }
}
