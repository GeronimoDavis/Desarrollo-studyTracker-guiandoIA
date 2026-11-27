# Tareas — 003 Sesión de estudio prolongada

| Campo | Valor |
| --- | --- |
| ID | 003-sesion-prolongada |
| Fecha | 2026-11-26 |
| Spec | `spec.md` (aprobada el 2026-11-26) |
| Plan | `plan.md` |
| Regla | Cada tarea dura 20–30 min, se cierra con sus tests en verde y se marca `[x]` al completarse. |

---

## Fase A — Backend: vigencia y renovación sin rotación

- [x] **T1.** Modificar `server/src/services/token.service.js`: constantes de 1 h y 30 d, helpers puros `ttlSeconds`, `buildAccessPayload`, `buildRefreshPayload`, `isValidTokenUserId` e `isExpired`; usar `expiresIn` numérico derivado de las constantes. Escribir `server/src/tests/token.service.test.js` verificando los valores (3600 / 2592000), el payload firmado y los helpers. | — | RF-001, RF-002 | Hecho cuando: los tests pasan y no hay literales `'15m'` ni `'7d'` en el servicio.
- [x] **T2.** Modificar `refresh()` en `server/src/services/auth.service.js` según D-02: validar el refresh guardado, devolver el mismo refresh junto con un access nuevo, sin `revokeById` ni `issueAndStoreTokens`; conservar `revokeAllForUser` en los casos de token inexistente/revocado/usuario ausente. Adaptar `server/src/tests/auth.test.js` (la rotación vieja se reemplaza por reutilización). | T1 | RF-006, RF-007, RF-014 | Hecho cuando: dos renovaciones consecutivas con el mismo token funcionan y un logout sigue revocando.
- [x] **T3.** Verificar cookies y contrato en `server/src/tests/auth.test.js`: `Max-Age` de access 3600 y refresh 2592000, atributos `HttpOnly`/`SameSite=lax`/`Secure` según entorno, cuerpo `{ data: { user } }` sin cambios, y límite de `/auth/refresh` intacto. | T2 | RF-003, RF-015, RF-016 | Hecho cuando: los tests pasan sin tocar controladores ni rutas.

## Fase B — Cliente: renovación silenciosa

- [x] **T4.** Crear `client/src/lib/authRetry.js` con los helpers puros `isAuthEndpoint`, `shouldRenewOn401`, `isAuthFailure` y `sessionExpiredMessage`, y `client/src/lib/authRetry.test.js` con sus casos (401 con/sin cookie, `skipAuthRefresh`, reintento, códigos de auth, mensaje en español). | — | RF-004, RF-008, RF-009 | Hecho cuando: los tests unitarios pasan y el módulo no importa React ni `window`.
- [x] **T5.** Modificar `client/src/api/client.js`: usar los helpers para renovar ante **cualquier 401** autenticada, con el `refreshPromise` single-flight existente y un solo reintento; agregar `setAuthRestoredHandler` / `notifyAuthRestored` y avisar cuando tengan éxito `/auth/login`, `/auth/register` o `/auth/refresh`. Crear `client/src/api/client.test.js` con `fetch` simulado. | T4 | RF-004, RF-005, RF-006, RF-008 | Hecho cuando: una 401 `UNAUTHENTICATED` produce refresh + reintento, y una 401 posterior no genera otro ciclo.
- [x] **T6.** Modificar `client/src/context/AuthContext.jsx`: registrar el handler de restauración, mantener un contador `authEpoch` (incrementado ante login/register/refresh exitosos), y mostrar un toast en español cuando falle la autenticación. Ampliar `client/src/context/AuthContext.test.jsx`. | T5 | RF-009, RF-011 | Hecho cuando: el toast aparece con el mensaje acordado y `authEpoch` cambia exactamente una vez por restauración.

## Fase C — Guardado automático del estudio pendiente

- [x] **T7.** Modificar `client/src/hooks/useSessionSave.js` para exponer `pendingPayload` y `isAuthError(error)` usando el helper puro de T4; conservar el payload tras un fallo de autenticación y limpiarlo recién cuando el guardado tenga éxito. Agregar tests en `client/src/hooks/useSessionSave.test.js`. | T4 | RF-010, RF-012, RF-013 | Hecho cuando: el payload pendiente sobrevive al error y se reutiliza el mismo `clientId` en el reintento.
- [x] **T8.** Modificar `client/src/context/TimerContext.jsx`: al fallar `saveCurrent()` por autenticación, conservar el payload y el snapshot; agregar un efecto sobre `authEpoch` que reintente el guardado automáticamente (reconstruyendo el payload desde `snapshot` si no hay payload en memoria), sin exigir click en “recuperar”. Extraer `payloadFromSnapshot` como función pura. | T6, T7 | RF-010, RF-011, RF-012 | Hecho cuando: tras una restauración, la sesión se guarda sola una vez y con el `clientId` original.
- [x] **T9.** Completar el efecto de T8: si el guardado automático falla por un error que no es de autenticación, mantener el pendiente y avisar; si tiene éxito, limpiar snapshot y lock, y mostrar confirmación. Ampliar `client/src/context/TimerContext.test.jsx` (incluido el caso de usuario distinto, que no guarda). | T8 | RF-012, RF-013 | Hecho cuando: no hay duplicados, no se guarda con otra cuenta y el error no-auth queda visible.

## Fase D — Gates y cierre

- [x] **T10.** Gate headless 1: usuario sembrado, cronómetro con más de 1 h simulado, borrar la cookie `st_access`, finalizar y guardar. Verificar renovación silenciosa, guardado sin login y sin errores de consola. | T9 | RF-004, RF-005 | Hecho cuando: la sesión se guarda y no aparece la pantalla de login.
- [x] **T11.** Gate headless 2: borrar `st_refresh`, provocar el fin de sesión, verificar el aviso en español; reloguear y comprobar guardado automático con una sola sesión en BD (mismo `clientId`). | T9 | RF-009, RF-010, RF-011, RF-012 | Hecho cuando: el aviso aparece y la BD tiene exactamente una sesión nueva.
- [x] **T12.** Gate headless 3: dos pestañas con la app abierta, renovación simultánea forzada. Verificar que ambas siguen autenticadas y que el refresh token reutilizado no revoca al otro. | T2 | RF-006, RF-007 | Hecho cuando: ninguna pestaña muestra el login y ambas pueden guardar.
- [x] **T13.** Gate headless 4: inspeccionar cookies (`Max-Age` 3600 / 2592000) y ejecutar la suite completa con `npm test`, `npm run lint` y `npm run build`. | T10, T11, T12 | RF-001, RF-002, RF-003 | Hecho cuando: todo queda en verde y no hay regresiones en auth ni en el cronómetro.
- [x] **T14.** Documentación y cierre: actualizar `README.md`, `docs/API.md`, `docs/QA.md`, `MEMORY.md` (≤ 50 líneas) y `specs/001-sistema-estudio/tasks.md` con la nota de continuidad; marcar los RF cubiertos. | T13 | todos | Hecho cuando: la documentación refleja el comportamiento final y la spec 003 queda lista para aceptación.

---

## Definition of Done — 003

- [x] Los 16 RF de `spec.md` están implementados y verificados.
- [x] No hay cambios de esquema, de endpoints ni de dependencias.
- [x] El cronómetro largo ya no provoca logout ni pérdida del estudio.
- [x] `npm test`, `npm run lint` y `npm run build` en verde.
- [x] Evidencia de los gates registrada en `docs/QA.md`.
