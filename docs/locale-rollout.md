# Idioma de cuenta

El render inicial usa la cookie, las preferencias del navegador y el país, en ese orden. Un enlace con `?lang=` permite abrir una edición concreta. India sin idioma de navegador usa inglés por su diversidad lingüística. Las altas por email y Google escriben el idioma explícitamente y el reenvío consulta el idioma de la cuenta.

El cambio de Prisma equivale a `ALTER TABLE users ALTER COLUMN lang SET DEFAULT 'en'`. Cambia el valor por omisión de futuras inserciones. Las filas existentes conservan su valor.

El backfill requiere Node 22.18 o posterior y una `DATABASE_URL` proporcionada al proceso. El comando predeterminado abre una transacción de solo lectura y muestra los IDs y cambios propuestos. Examina el país predominante de vistas externas asociadas a la cuenta. Las cuentas sin país claro, con país hispanohablante o con rastro de una elección en `profile_update_attempts` se conservan. Se limita a cuentas anteriores al 10 de diciembre de 2026 UTC. La detección por país de India propone inglés. El modo `--apply` aplica los candidatos aún elegibles en una transacción, previa revisión del operador.