# Especificación 003 — Sesión de estudio prolongada (renovación automática)

| Campo | Valor |
| --- | --- |
| ID | 003-sesion-prolongada |
| Fecha | 2026-11-26 |
| Estado | Aprobada (2026-11-26) |
| Spec base | `specs/001-sistema-estudio/spec.md` (MVP) y `specs/002-tema-oscuro/spec.md` (tema) |
| Tipo | Corrección de comportamiento de autenticación, sin cambios de datos ni de API |

---

## 1. Problema (POR QUÉ)

Hoy el token de acceso dura **15 minutos** y su cookie (`st_access`) se elimina
sola al vencer. Cuando el cronómetro queda corriendo más de ese tiempo, al
finalizar y guardar, el servidor responde `401 UNAUTHENTICATED` (no
`TOKEN_EXPIRED`). El cliente sólo intenta renovar con `TOKEN_EXPIRED`, así que
muestra el login y descarta el cronómetro en curso: **se pierde la sesión de
estudio**.

Además, el refresh token se **rota** en cada renovación: si otra pestaña ya lo
usó, el servidor revoca todos los tokens del usuario. Tener la app abierta en
dos pestañas puede desloguear al usuario sin acción explícita.

Esto contradice el propósito de la app: registrar tiempo de estudio aunque un
bloque dure más de una hora o la pestaña quede abierta mucho tiempo.

## 2. Alcance (QUÉ se resuelve)

- Renovar la autenticación en segundo plano para que el usuario **no tenga que
  volver a loguearse** mientras su refresh token siga vigente.
- Extender la vigencia de los tokens para cubrir bloques de estudio largos.
- Evitar que la renovación desloguee otras pestañas.
- Cuando la sesión expire de verdad, conservar el estudio en curso y guardarlo
  automáticamente apenas el usuario vuelva a autenticarse.

### 2.1 Fuera de alcance (acordado en la entrevista)

- No se altera el esquema de base de datos ni se crean endpoints nuevos.
- No se agrega UI nueva de login (ni checkbox “recordarme” ni pantallas nuevas).
- No se modifica el motor del cronómetro: pausas, descansos, tiempo efectivo,
  rachas e idempotencia siguen iguales.
- No se agrega renovación preventiva con timers periódicos; la renovación es
  bajo demanda, cuando el servidor responde `401`.

## 3. Requisitos funcionales (EARS)

### Vigencia de tokens

**RF-001.** El sistema DEBE emitir tokens de acceso con una vigencia de
**1 hora** (3600 segundos).

**RF-002.** El sistema DEBE emitir tokens de renovación con una vigencia de
**30 días**.

**RF-003.** El sistema DEBE conservar las propiedades `HttpOnly`,
`SameSite=lax` y `Secure` según el entorno en las cookies de autenticación.

### Renovación silenciosa

**RF-004.** Cuando una petición autenticada reciba un `401` porque el token de
acceso venció **o porque la cookie de acceso ya no está presente**, el sistema
DEBE renovar con el token de renovación y reintentar la petición original una
sola vez, sin mostrar el login ni interrumpir al usuario.

**RF-005.** La renovación silenciosa DEBE aplicar a **todas** las peticiones
autenticadas de la app (guardado de sesiones, materias, dashboard, reportes,
ajustes y perfil), no únicamente al guardado del cronómetro.

**RF-006.** Cuando se renueve un token de acceso, el sistema DEBE mantener el
mismo token de renovación vigente y **no revocarlo**; por lo tanto, el token de
renovación DEBE ser reutilizable hasta su vencimiento.

**RF-007.** Cuando dos o más pestañas renueven al mismo tiempo, el sistema NO
DEBE desloguear a ninguna de ellas como consecuencia de la renovación.

**RF-008.** Si la petición reintentada después de renovar vuelve a recibir
`401`, el sistema DEBE tratar la sesión como inválida sin volver a renovar ni
entrar en un bucle de reintentos.

### Fin real de la sesión y recuperación del estudio

**RF-009.** Si el token de renovación no existe, venció, fue revocado o no se
pudo renovar por cualquier motivo, el sistema DEBE mostrar un aviso en español
que explique que la sesión terminó, antes de llevar al usuario al login.

**RF-010.** Cuando una sesión de estudio quede sin guardar porque terminó la
autenticación, el sistema DEBE conservar el cronómetro en el almacenamiento
local del navegador.

**RF-011.** Cuando el mismo usuario se autentique nuevamente, el sistema DEBE
reintentar **automáticamente** el guardado de la sesión pendiente, sin exigir
que el usuario presione “recuperar”.

**RF-012.** El reintento automático DEBE reutilizar el mismo `clientId` y
respetar la idempotencia vigente: si la sesión ya había sido guardada, NO DEBE
crear una segunda sesión.

**RF-013.** Si el guardado automático falla por un error que no sea de
autenticación, el sistema DEBE conservar la sesión pendiente para un nuevo
intento y mostrar el error al usuario.

### Límites y seguridad

**RF-014.** Cuando el usuario cierre sesión expresamente o cambie su
contraseña, el sistema DEBE revocar el token de renovación y NO DEBE renovar la
sesión automáticamente después.

**RF-015.** La renovación DEBE seguir sujeta al límite de peticiones existente
para el endpoint de renovación, sin relajar ni eliminar dicho límite.

**RF-016.** La funcionalidad DEBE implementarse sin cambios de esquema de base
de datos, sin nuevos endpoints y sin cambiar el formato de las respuestas
`{ data: ... }` / `{ error: { code, message } }`.

## 4. Casos límite

| Caso | Comportamiento esperado |
| --- | --- |
| Cronómetro corriendo más de 1 hora | Al guardar se renueva el acceso en silencio y la sesión se guarda sin pedir login. |
| Cookie de acceso borrada por el navegador | Se trata como sesión vencida y se renueva; no se muestra el login. |
| Dos pestañas abiertas con cronómetros distintos | Ninguna desloguea a la otra; ambas pueden guardar. |
| Refresh vencido después de 30 días | Aviso en español, cronómetro conservado y guardado automático tras el nuevo login. |
| Refresh revocado por logout o cambio de contraseña | No se renueva; se requiere login nuevo y se aplica la recuperación del mismo usuario. |
| Fallo de renovación por límite de peticiones | Se considera fallo de sesión; aviso + guardado pendiente. |
| Reintento que vuelve a dar `401` | Se detiene el ciclo de renovación; aviso + guardado pendiente. |
| Guardado pendiente de otro usuario distinto | No se guarda con la cuenta nueva; se conserva asociada al usuario original. |

## 5. Criterios de aceptación (verificables)

- Un bloque de estudio de más de 1 hora se guarda sin que aparezca el login.
- Ante un `401` de acceso ausente o vencido se observa una petición de
  renovación y luego el reintento de la petición original, con un solo ciclo.
- Tras una renovación, el token de renovación previo sigue siendo válido.
- Dos pestañas que renuevan simultáneamente siguen autenticadas.
- Con el refresh vencido aparece el aviso y, al reloguear, la sesión pendiente
  se guarda sola, una sola vez (mismo `clientId`).
- Un logout explícito o un cambio de contraseña impiden la renovación
  automática posterior.
- `npm test`, `npm run lint` y `npm run build` quedan en verde.
- No hay cambios en `server/.env`, en el esquema de MySQL ni en las rutas de la
  API.

---

## 6. Decisiones de la entrevista (registro)

1. **Renovación silenciosa + vigencias ampliadas**, no una sola de las dos.
2. **Access de 1 hora.**
3. **Refresh de 30 días.**
4. **Aviso + guardado automático al reloguear** cuando el refresh falle.
5. **Sin rotación del refresh token** para eliminar el deslogeo entre pestañas.
6. Queda fuera: esquema/API nueva, UI nueva de login, motor del cronómetro y
   renovación preventiva en segundo plano.
