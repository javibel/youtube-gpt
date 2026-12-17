import { connectInstagram, openAppSecret, validInstagramState } from '@/lib/instagram-token';

// Only a link minted by our own server carries a valid state.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const page = (status: number, text: string) => new Response(text, {
    status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  });
  if (!validInstagramState(params.get('state'))) return page(400, 'Enlace no válido o caducado.');
  const code = params.get('code');
  if (!code) return page(400, 'Instagram no concedió el permiso.');
  try {
    const result = await connectInstagram(code, openAppSecret(request.headers.get('cookie')));
    return result === 'ok' ? page(200, 'Instagram conectado. Ya puedes cerrar esta pestaña.') : page(502, `No se pudo conectar: ${result}`);
  } catch {
    return page(502, 'No se pudo conectar: error');
  }
}
