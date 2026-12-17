import { adoptInstagramToken, instagramConnectUrl, sealAppSecret, SECRET_COOKIE } from '@/lib/instagram-token';

export const dynamic = 'force-dynamic';

// Lets the owner paste a token issued by Meta's panel. It needs no login of ours:
// the only thing it can ever store is a working token of our own Instagram account.
// It also takes the Instagram app secret, and then runs the permission flow with it.
const page = (status: number, message = '') => new Response(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Conectar Instagram</title>
<body style="font:18px/1.5 system-ui;background:#0b0b10;color:#fff;max-width:520px;margin:12vh auto;padding:0 20px"><h1 style="font-size:28px">Conectar Instagram</h1>
${message ? `<p role="status" style="font-size:20px;font-weight:700;color:${status === 200 ? '#4ade80' : '#fb7185'}">${message}</p>` : ''}
${status === 200 && message ? '' : `<form method="post"><label for="token">Pega aquí la clave de Meta</label><input id="token" name="token" type="password" autocomplete="off" required style="width:100%;box-sizing:border-box;font-size:18px;padding:14px;margin:10px 0;border-radius:10px;border:1px solid #555;background:#17171f;color:#fff"><button style="width:100%;font-size:18px;font-weight:700;padding:14px;border:0;border-radius:10px;background:#e84d5b;color:#fff">Guardar</button></form>`}</body></html>`, {
  status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' },
});

export async function GET() { return page(200); }

export async function POST(request: Request) {
  if (Number(request.headers.get('content-length') ?? 0) > 4096) return page(413, 'Lo que has pegado es demasiado largo.');
  const token = String((await request.formData().catch(() => null))?.get('token') ?? '').trim();
  if (/^[0-9a-f]{32}$/.test(token)) return new Response(null, {
    status: 303,
    headers: {
      Location: instagramConnectUrl(), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
      'Set-Cookie': `${SECRET_COOKIE}=${sealAppSecret(token)}; Path=/api/instagram; Max-Age=900; HttpOnly; Secure; SameSite=Lax`,
    },
  });
  if (!/^IG[A-Za-z0-9_-]{40,1000}$/.test(token)) return page(400, 'Eso no parece la clave: vuelve a copiarla entera desde la página de Meta.');
  try {
    const result = await adoptInstagramToken(token);
    return result === 'ok' ? page(200, 'Instagram conectado. Ya puedes cerrar esta pestaña.') : page(400, `No se pudo conectar: ${result}`);
  } catch {
    return page(502, 'No se pudo conectar: error. Vuelve a intentarlo.');
  }
}
