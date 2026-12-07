// Cuentas internas / de prueba — NUNCA reciben emails de marketing (G4).
// Confirmadas por Javier 2026-06-13. Añadir aquí cualquier cuenta de test futura.
export const internalAccountEmails = Object.freeze([
  'javibel214@gmail.com',
  'javibel@yahoo.com',
  'jimeno_plata@yahoo.es',
  'ytbeviral@gmail.com',      // Gmail de la marca/soporte
  'cwsdcrtest@gmail.com',     // cuenta de test de la revisión Chrome Web Store (mayo 2026) — no es un usuario real
  'cwsctsqa@gmail.com',       // idem — nombre "qwerty", email sin verificar, 0 uso
  'antibrg01@blogerspace.com',// correo temporal
  'gorgeous1@web-library.net',// correo temporal
]);
const INTERNAL_EMAILS = new Set<string>(internalAccountEmails);

export function isInternalAccount(email: string | null | undefined): boolean {
  if (!email) return false;
  return INTERNAL_EMAILS.has(email.trim().toLowerCase());
}
