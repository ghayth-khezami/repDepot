import { getServerApiUrl } from "@/lib/api-url";

/**
 * bebedepot.tn/suivi/<token>/contrat → the déposant's contract PDF (link sent on WhatsApp).
 * Same secret token as the tracking page; the PDF itself comes from the API.
 */
const TOKEN_RE = /^[A-Za-z0-9_-]{22,64}$/;

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN_RE.test(token)) return new Response("Contrat introuvable", { status: 404 });

  const headers: Record<string, string> = { Accept: "application/pdf" };
  if (process.env.INTERNAL_API_KEY) headers["x-internal-key"] = process.env.INTERNAL_API_KEY;
  try {
    const res = await fetch(`${getServerApiUrl()}/public/suivi/${encodeURIComponent(token)}/contrat.pdf`, { headers, cache: "no-store" });
    if (res.status === 404) return new Response("Contrat introuvable", { status: 404 });
    if (!res.ok) return new Response("Contrat indisponible pour le moment, réessayez plus tard.", { status: 502 });
    return new Response(await res.arrayBuffer(), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": res.headers.get("content-disposition") ?? 'inline; filename="contrat.pdf"',
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  } catch {
    return new Response("Contrat indisponible pour le moment, réessayez plus tard.", { status: 502 });
  }
}
