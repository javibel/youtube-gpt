import { instagramConnectUrl } from '@/lib/instagram-token';

export const dynamic = 'force-dynamic';

// Short address for the owner's phone. Safe to be public: the callback only
// ever stores a token that belongs to our own Instagram account.
export async function GET() {
  return new Response(null, {
    status: 302,
    headers: { Location: instagramConnectUrl(), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' },
  });
}
