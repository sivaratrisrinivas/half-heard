import { checkLimitsReady } from "../../../lib/limits.mjs";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({
    elevenlabs: Boolean(process.env.ELEVENLABS_API_KEY),
    fireworks: Boolean(process.env.FIREWORKS_API_KEY),
    limits: await checkLimitsReady(),
  });
}
