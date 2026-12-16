export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({
    groq: Boolean(process.env.GROQ_API_KEY),
    fireworks: Boolean(process.env.FIREWORKS_API_KEY),
  });
}
