# Plan técnico — 003 Sesión de estudio prolongada

| Campo | Valor |
| --- | --- |
| ID | 003-sesion-prolongada |
| Fecha | 2026-11-26 |
| Spec | `spec.md` (aprobada el 2026-11-26) |
| Estado | borrador → pendiente de aprobación |
| Restricción | Sin cambios de esquema, sin endpoints nuevos, sin dependencias nuevas |

---

## 1. Situación actual (verificada por lectura)

| Pieza | Hoy | Problema |
| --- | --- | --- |
| `server/src/services/token.service.js` | Access `15m`, refresh `7d` (constants en ms) | Bloques > 15 min vencen el access. |
| `server/src/utils/cookies.js` | `st_access` con `maxAge = ACCESS_TOKEN_TTL_MS` | El navegador **borra** la cookie al vencer; llega `UNAUTHENTICATED`, no `TOKEN_EXPIRED`. |
| `server/src/services/auth.service.js` `refresh()` | Revoca el refresh usado y emite uno nuevo | Dos pestañas que refrescan se revocan entre sí; la que pierde ejecuta `revokeAllForUser`. |
| `client/src/api/client.js` | Sólo renueva si `error.code === 'TOKEN_EXPIRED'` | Con cookie ausente (`UNAUTHENTICATED`) llama `notifyAuthFailure()` y desloguea. |
| `client/src/context/AuthContext.jsx` | Registra `setAuthFailureHandler(clearAuth)` | No hay canal para avisar “sesión restaurada” al cronómetro. |
| `client/src/context/TimerContext.jsx` | `saveCurrent()` / `retrySave()` usan `useSessionSave.retry()` con `clientId` estable; hay snapshot por `userId` | El guardado diferido depende de que el usuario presione “recuperar” y de que el payload siga en memoria. |

## 2. Decisiones técnicas

| # | Decisión | Alternativa descartada | Por qué |
| --- | --- | --- | --- |
| D-01 | Constantes de TTL en **segundos** derivadas de las constantes en ms (`ttlSeconds(ms)`) | Escribir `'1h'` / `'30d'` como strings | Evita que el `expiresIn` del JWT y el `maxAge` de la cookie se desincronicen. |
| D-02 | `refresh()` **no escribe** en BD: valida el refresh guardado, emite un access nuevo y devuelve el mismo refresh | Rotar y devolver uno nuevo | RF-006/RF-007; elimina el deslogeo entre pestañas sin lock ni BroadcastChannel. |
| D-03 | El cuerpo de `/auth/refresh` sigue siendo `{ data: { user } }`; `setAuthCookies` recibe el refresh **reutilizado** | Agregar `setAccessTokenCookie` y cambiar el controlador | RF-016: no cambiar contrato ni agregar helper si el existente funciona. |
| D-04 | Renovar ante **cualquier `401`** de una petición autenticada, con `!skipAuthRefresh && !isRetry` | Seguir filtrando por `TOKEN_EXPIRED` | RF-004; cubre tanto token vencido como cookie borrada. |
| D-05 | Renovación **single-flight** existente (`refreshPromise`) + un solo reintento | Reintentos múltiples o refresh por petición | RF-008; evita bucles y tormenta de renovaciones. |
| D-06 | Canal `setAuthRestoredHandler` en `api/client.js` → `authEpoch` en `AuthContext` → efecto en `TimerContext` | Registro global de handlers en el cronómetro | Un solo handler que ya tiene dueño (AuthContext); sin nueva librería ni estado global. |
| D-07 | Guardado pendiente reconstructible desde `snapshot` (`restoreSnapshot` + `buildSessionPayload`) | Guardar el payload en una variable global | Sobrevive a recarga de página y a logout; reutiliza el `clientId` del snapshot → idempotencia (RF-012). |
| D-08 | Aviso de fin de sesión con `showToast` de `ToastProvider` (ya existe) | Nuevo componente de diálogo | RF-009 sin UI nueva; `AuthProvider` ya está dentro de `ToastProvider`. |
| D-09 | Mantener `revokeAllForUser` cuando el refresh no existe/fue revocado y en logout/cambio de contraseña | Relajar la revocación | RF-014; la seguridad ante robo/revocación no se toca. |
| D-10 | Sin renovación preventiva por timer | Renovar cada X minutos | Fuera de alcance acordado; la renovación ocurre bajo demanda. |

## 3. Flujo objetivo

```text
Cronómetro en curso (más de 1 h)
  → guardar: petición con access vencido / cookie ausente
  → servidor: 401 UNAUTHENTICATED (o TOKEN_EXPIRED)
  → cliente: POST /auth/refresh con el mismo refresh (30 d, sin rotar)
  → cliente: reintentar guardado UNA VEZ con el mismo clientId
  → servidor: 201/200, sesión guardada; toast silencioso si corresponde

Refresh vencido o revocado
  → aviso ("Tu sesión terminó; guardaremos tu estudio al volver a entrar")
  → snapshot local conservado
  → usuario inicia sesión
  → API notifica sesión restaurada (authEpoch++)
  → TimerContext reconstruye el payload del snapshot y guarda automáticamente
  → idempotencia evita duplicar; se limpian snapshot y lock
```

## 4. Funciones puras (nuevas o extraídas)

### Backend — `server/src/services/token.service.js`
```js
export const ACCESS_TOKEN_TTL_MS = 60 * 60 * 1000;              // 1 h
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;   // 30 d

export function ttlSeconds(ms) {            // 3_600_000 -> 3600
  return Math.floor(ms / 1000);
}

export function buildAccessPayload(userId) {
  return { sub: String(userId), typ: 'access' };
}

export function buildRefreshPayload(userId, jti) {
  return { sub: String(userId), typ: 'refresh' };
}

export function isValidTokenUserId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0;
}

export function isExpired(expiresAt, now) {
  return new Date(expiresAt).getTime() <= now;
}
```
`signAccessToken` usa `expiresIn: ttlSeconds(ACCESS_TOKEN_TTL_MS)`;
`signRefreshToken` usa `expiresIn: ttlSeconds(REFRESH_TOKEN_TTL_MS)`.

### Backend — `server/src/services/auth.service.js`
```js
// refresh(): sin transacción de escritura
if (!isValidTokenUserId(payload.sub)) -> invalidRefresh()
stored = await findRefreshTokenByToken(refreshToken)
if (!stored || stored.revoked_at) -> revokeAllForUser(userId); invalidRefresh()
if (isExpired(stored.expires_at, Date.now())) -> revokeById(stored.id); invalidRefresh()
user = await findById(stored.user_id)
if (!user) -> revokeAllForUser(userId); invalidRefresh()
return { user, tokens: { accessToken: signAccessToken(userId), refreshToken } }
```

### Cliente — `client/src/lib/authRetry.js` (nuevo)
```js
export const AUTH_ENDPOINTS = ['/auth/login', '/auth/register', '/auth/refresh'];
export const AUTH_ERROR_CODES = ['UNAUTHENTICATED', 'TOKEN_EXPIRED', 'INVALID_REFRESH'];

export function isAuthEndpoint(path) { ... }
export function shouldRenewOn401({ status, skipAuthRefresh, isRetry }) {
  return status === 401 && !skipAuthRefresh && !isRetry;
}
export function isAuthFailure(error) {
  return AUTH_ERROR_CODES.includes(error?.code);
}
export function sessionExpiredMessage(isAuthError) {
  return isAuthError
    ? 'Tu sesión terminó. Guardaremos tu estudio cuando vuelvas a entrar.'
    : null;
}
```

### Cliente — `client/src/context/TimerContext.jsx`
```js
function payloadFromSnapshot(snapshot, userId) {  // puro, extraído
  if (!snapshot || !userId) return null;
  const restored = restoreSnapshot(snapshot, Date.now());
  return restored ? buildSessionPayload(restored) : null;
}
```

## 5. Archivos a modificar / crear

| Archivo | Cambio |
| --- | --- |
| `server/src/services/token.service.js` | TTL 1 h / 30 d, helpers puros, `expiresIn` numérico. |
| `server/src/services/auth.service.js` | `refresh()` sin rotación ni escritura; devuelve el mismo refresh. |
| `server/src/tests/auth.test.js` | Ajustar tests de rotación; agregar TTL, reutilización y doble renovación. |
| `client/src/lib/authRetry.js` (nuevo) | Helpers puros de decisión de renovación. |
| `client/src/lib/authRetry.test.js` (nuevo) | Tests unitarios de los helpers. |
| `client/src/api/client.js` | Renovar ante cualquier 401; `setAuthRestoredHandler`; notificar en login/register/refresh exitosos. |
| `client/src/api/client.test.js` (nuevo) | Tests con `fetch` simulado: 401 → refresh → reintento; sin bucle; avisos. |
| `client/src/context/AuthContext.jsx` | `authEpoch` + handler de restauración; toast de fin de sesión. |
| `client/src/context/AuthContext.test.jsx` | Tests de `authEpoch` y aviso. |
| `client/src/hooks/useSessionSave.js` | Exponer `pendingPayload` y distinguir error de autenticación. |
| `client/src/context/TimerContext.jsx` | Guardar payload pendiente; efecto sobre `authEpoch`; reconstruir desde snapshot; limpiar snapshot/lock. |
| `client/src/context/TimerContext.test.jsx` | Tests de guardado automático tras restauración e idempotencia. |
| `README.md` | Sección “Sesiones largas” con el comportamiento nuevo. |
| `docs/API.md` | Aclarar que `/auth/refresh` conserva el refresh token y que el access dura 1 h. |
| `docs/QA.md` | Evidencia de los gates (cookie borrada, dos pestañas, refresh vencido). |
| `MEMORY.md` | Estado, decisiones y aprendizajes de la spec 003 (≤ 50 líneas). |
| `specs/001-sistema-estudio/tasks.md` | Nota de continuidad hacia la spec 003. |

**No se tocan:** `server/src/utils/cookies.js` (hereda los TTL), controladores,
rutas, migraciones, `DB.sql`, esquema, dependencias, motor del cronómetro, UI de login.

## 6. Estrategia de pruebas

| RF | Prueba |
| --- | --- |
| RF-001, RF-002 | Test unitario de constantes y del `expiresIn` del JWT decodificado (1 h / 30 d). |
| RF-003 | Test de `auth.test.js` sobre atributos de cookies (`maxAge`, HttpOnly, SameSite). |
| RF-004, RF-005 | `client.test.js`: 401 con `UNAUTHENTICATED` en distintos paths → refresh + reintento; sin login. |
| RF-006 | `auth.test.js`: refrescar dos veces con el mismo token; el token sigue sirviendo. |
| RF-007 | Gate headless: dos pestañas refrescan a la vez; ambas siguen autenticadas. |
| RF-008 | `client.test.js`: 401 tras el reintento → un solo refresh, sin bucle; aviso. |
| RF-009 | `AuthContext.test.jsx`: handler de fallo muestra toast en español. |
| RF-010, RF-011 | `TimerContext.test.jsx` + gate: snapshot pendiente → `authEpoch` → guardado sin click. |
| RF-012 | Test de idempotencia: mismo `clientId` → una sola sesión en BD. |
| RF-013 | `TimerContext.test.jsx`: error no auth mantiene pendiente y avisa. |
| RF-014 | `auth.test.js`: logout/cambio de contraseña revoca y el refresh posterior falla. |
| RF-015 | Test de límite de `/auth/refresh` existente sigue en pie. |
| RF-016 | Diff revisado: sin migraciones, sin rutas nuevas, sin cambios de `{ data }`. |

**Gates en navegador** (Edge headless + CDP, usuario temporal sembrado):
1. Borrar la cookie `st_access` → finalizar cronómetro → sesión guardada sin login.
2. Forzar refresh inválido (borrar `st_refresh`) → aviso → reloguear → guardado automático.
3. Dos pestañas → renovación simultánea → ambas siguen autenticadas.
4. Cookies con `Max-Age` de 3600 / 2592000.

Cierre de cada tarea: `npm test`, `npm run lint`, `npm run build`.

## 7. Riesgos y mitigaciones

- **Timer de Toast**: `showToast` usa `setTimeout` 4 s; en tests limpiar con `vi.useFakeTimers` o `cleanup`.
- **Efecto con `authEpoch`**: evitar guardar dos veces usando un `pendingSaveRef` que se limpie al iniciar el reintento.
- **Snapshot ajeno**: el guardado automático sólo se hace si `readSnapshot(userId)` corresponde al usuario autenticado; con otro usuario no se guarda.
- **Cookie refrescada con `maxAge` mayor al `expires_at` en BD**: inofensivo; la BD es la autoridad y rechaza el refresh vencido.
- **Tests viejos de rotación**: se actualizan en la misma tarea que cambia `refresh()`, no se dejan para el final.

## 8. Definition of Done

- [ ] Access 1 h y refresh 30 d verificados en tests.
- [ ] Cualquier 401 autenticado renueva y reintenta una vez, sin login.
- [ ] Refresh reutilizable; dos pestañas no se desloguean entre sí.
- [ ] Fin real de sesión avisa y guarda automáticamente al reloguear, sin duplicar.
- [ ] Logout/cambio de contraseña siguen revocando.
- [ ] Sin esquema, API nueva, UI nueva de login ni dependencias.
- [ ] `npm test`, `npm run lint`, `npm run build` en verde y evidencia en `docs/QA.md`.
