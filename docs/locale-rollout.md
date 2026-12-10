# Idioma de cuenta

El render inicial usa la cookie, las preferencias del navegador y el país, en ese orden. Un enlace con `?lang=` permite abrir una edición concreta. India sin idioma de navegador usa inglés por su diversidad lingüística. Las altas por email y Google escriben el idioma explícitamente y el reenvío consulta el idioma de la cuenta.

El cambio de Prisma equivale a `ALTER TABLE users ALTER COLUMN lang SET DEFAULT 'en'`. Cambia el valor por omisión de futuras inserciones. Las filas existentes conservan su valor.

El backfill requiere Node 22.18 o posterior y una `DATABASE_URL` proporcionada al proceso. El comando predeterminado abre una transacción de solo lectura y muestra los IDs y cambios propuestos. Examina el país predominante de vistas externas asociadas a la cuenta. Las cuentas sin país claro, con país hispanohablante o con rastro de una elección en `profile_update_attempts` se conservan. Se limita a cuentas anteriores al 10 de diciembre de 2026 UTC. La detección por país de India propone inglés. El modo `--apply` aplica los candidatos aún elegibles en una transacción, previa revisión del operador.

La preferencia del perfil admite los siete idiomas. En bases que tengan el `CHECK` anterior creado con `prisma/profile-update-attempt.sql`, `prisma/profile-language-locales.sql` amplía el conjunto de idiomas sin reescribir filas. Para el SEO se sirven URLs estables `?lang=` con alternates recíprocos en portada, extensión, precios, acceso, alta y SEO Score. La portada pasa a renderizar por petición.

Las pantallas sin diccionario y la generación que aún utiliza el contrato bilingüe mantienen inglés como reserva para los cinco idiomas nuevos. Los correos web de alta, verificación, onboarding, reactivación y conversión usan el idioma de la cuenta. Las plantillas transaccionales de facturación y el script histórico de la campaña Fundador conservan su implementación previa.

La extensión 2.15.0 usa la preferencia del selector, el idioma de la cuenta vinculada o el de Chrome. Sus enlaces a YTubViral conservan `lang` y la atribución. `node chrome-extension/pack.js` escribe el ZIP en la raíz de la copia.

El informe semanal del agente agrupa altas y etapas por idioma de cuenta y por país de la primera vista externa identificada. Para la bienvenida de instalación usa el idioma observado en `/extension` y deduplica por `install_ref`. Los registros históricos sin señal se cuentan como `unknown`. Una bienvenida observada es una señal de adquisición y puede quedar sin registrar si el navegador bloquea el análisis.