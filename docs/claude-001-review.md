# Entrega Claude 001 — 30/11/2026

Base: `5657be73`. Copia independiente: `work/web-claude-001-2026-11-30`, rama `claude-001`. El clon falló por `CreateFileMapping / Win32 error 5` del sh de Git; se copiaron los datos `.git` (sin enlaces ni alternates) y se hizo checkout del commit indicado. `node_modules` es una junction de solo lectura de uso a las dependencias existentes; no hubo instalación, arranque, push ni deploy.

## Cambios y verificación

- Mock explícito del módulo legacy en las 11 rutas/12 handlers con fallback. Comprueba identidad de petición y respuesta, cuerpo sin consumir y ausencia de trabajo nativo. Con alguna cabecera presente, las 11 operaciones con validación de clave/ref rechazan valores ausentes, vacíos o malformados sin delegar. GET A/B conserva su contrato nativo de autenticación (no valida UUID); sus pruebas ahora seleccionan esa vía expresamente. Token y best-time/use conservan sus contratos sin fallback.
- Keywords: la publicación fija del 01/10 dejó de ser reciente para el filtro de 720 horas. La fixture ahora publica 48 horas antes del momento de prueba y las aserciones usan esa misma fecha. Competitor: faltaban los helpers reales de generación de la vista; se cargan junto con sus listeners, sin sustituir la generación por un mock de éxito. No cambió código de la extensión ni de las rutas.
- Scorecard: `git show` conserva la comparación de reglas y golden inputs; captura stdout en un archivo temporal para entornos Windows que deniegan las pipes de procesos hijos.
- Boundary: esquemas de proveedores/campos de cuenta y condición de reserva Haiku trasladados a `native-provider-owner.cjs`. El registro conserva validación y captura; el release conserva exactamente la política de autorización. Escáner y reglas intactos. No activa OpenAI ni altera el presupuesto existente.
- PASS: las 23 suites de extensión que referencian rutas (sin PostgreSQL), 1.593 casos; adicionalmente keywords-native 66 y competitor-native 57. PASS boundary, native-host-configuration, web-count-input-compatibility, anthropic-adapter, openai-adapter, configuration-service, configuration-bootstrap, shared-runtime, operational-runtime, platform-model-readiness, openai-bootstrap y web-model-readiness. TypeScript sin errores; `git diff --check` correcto.
- `migration:verify` completo no ejecutado: falta `pwsh`; al invocar el mismo script con Windows PowerShell rechaza el nombre de copia, pues solo permite `migration-web`/`migration-agent`. Guarda sin modificar. Las suites anteriores se ejecutaron directamente con `node scripts/migration/<nombre>.test.cjs`. Sin pruebas de navegador, base real ni proveedores reales.

## PM2/local-agent: inspección de archivos, sin ejecutar controles

Los nombres y funciones se reconstruyen desde scripts y registros locales; el estado `errored` lo comunica Claude, no se consultó el daemon.

| Proceso | Función según código/registro |
|---|---|
| ytubviral-validation-v31 | Supervisor que lanza una vez el proceso del agente migrado, registra Ready/latidos y solicita cierre al completar siete días. No admite reinicio automático. |
| ytubviral-validation-v31-watch | Observador cada 60 s de identidad PM2, parentela y estado; escribe observaciones para el panel, sin ejecutar tareas del agente. |
| ytubviral-validation-v31-observations | Coordinador acotado de 119 controles del 21–27/11: 56 auditorías, 56 lecturas SQL y 7 lotes de comprobaciones HTTP públicas. |
| ytubviral-validation-v31-watch-recovery | Sustituto del observador tras su fallo del 21/11; observa el mismo agente, permite dos reintentos breves de lectura de metadatos. |
| ytubviral-validation-v31-observations-recovery | Sustituto del coordinador; excluye controles ya intentados, espera actividad confirmada y conserva el final de la ventana del mismo agente. |

El registro del 13/11 explica la modificación de restart.bat/restart.ps1/tray.ps1: impedir que los controles antiguos reiniciaran el agente legado o una ejecución de validación ya consumida, y mostrar el estado observado en el panel durante el relevo. El efecto fue retirar los controles habituales de reinicio/pausa; el relevo quedó pendiente. Esto no demuestra que aquel cambio fuera una solución adecuada.

Restaurar solo esos tres archivos a sus versiones Git no borra datos, trabajos ni credenciales. Se pierde la interfaz de observación añadida y vuelve el control de `ytubviral-agent`, no de v31. Restaurar archivos no arranca nada por sí solo. Ejecutar después el restart.bat antiguo sí mata TODOS los powershell.exe (`taskkill /F /IM powershell.exe`) y reinicia/arranca PM2; no equivale a una reversión sin efectos. No se revirtió ni ejecutó nada de esto.

Pendiente: revisión de Claude y decisión de publicación; interruptor real de proveedor y migración del agente fuera de este encargo. Precios, límites y autorizaciones de Javier no se deciden aquí.
