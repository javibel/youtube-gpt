// Compatibilidad con la extensión publicada en Chrome Web Store (v2.11.1).
// Esa versión no envía `Idempotency-Key` ni `X-YTV-Read-Ref`; las rutas nuevas
// las exigen y le devolvían 400, dejando la extensión inservible para todos los
// usuarios instalados. Mientras no se publique una versión nueva, las peticiones
// sin ninguna de las dos cabeceras se sirven con los handlers anteriores
// (restaurados de d8d4ede0). Estas rutas de extensión no llaman a modelos de IA.
// Retirar cuando la versión nueva esté publicada y adoptada.
// Las rutas aplican esta misma condición en línea (con import dinámico del handler
// legacy) para no añadir dependencias estáticas a los arneses de test.
export function isLegacyExtensionRequest(request: Request): boolean {
  return !request.headers.has('idempotency-key') && !request.headers.has('x-ytv-read-ref');
}
