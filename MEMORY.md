# MEMORY.md — Estado del proyecto

## Estado actual
- Spec 001 (`specs/001-sistema-estudio/`) cerrada y aprobada (Fases 1–6, T74–T103 en `[x]`): auth, materias, sesiones, temporizador libre/fijo, dashboard, reportes, heatmap y ajustes.
- Spec 002 (`specs/002-tema-oscuro/`) cerrada y pusheada (`528a862`): modo oscuro de dos estados, `localStorage` + script anti-destello, 22 tareas en `[x]`, 0 fallos de contraste AA en 7 pantallas.
- Spec 003 `003-sesion-prolongada` **implementada y verificada** (aprobada el 2026-11-26): access 1 h, refresh 30 d sin rotación, renovación ante cualquier 401 y guardado automático al reloguear; 14 tareas en `[x]` y gate headless 12/12. Pending de commit/push con autorización.
- Backend Express + MySQL 8.0.46 (`study_tracker`, InnoDB, `utf8mb4_0900_ai_ci`) y cliente React 19 + Vite en `http://localhost:5173`; API en `http://localhost:4000`.
- Verificación final de la 003: 62 tests de server + 119 de client, lint sin warnings, build OK y evidencia en `docs/QA.md`.
- Gobernanza SDD activa: `docs/constitution.md` (6 principios), este `MEMORY.md` (estado vivo, ≤ 50 líneas) y los comandos `/sdd-feature` y `/sdd-implement` en `.opencode/commands/`.
- Regla de trabajo: **pedir confirmación al usuario antes de cada `git commit` / `git push`** (está en `AGENTS.md`).

## Decisiones (y por qué)
- **MySQL 8.x con `utf8mb4_0900_ai_ci`**: activa los `CHECK` constraints (8.0.16+) y mantiene el esquema aprobado.
- **Tiempo efectivo ≠ tiempo de reloj**: en modo fijo los descansos no suman efectivo; en modo libre las pausas tampoco. La base guarda segundos.
- **Abandonos**: una sesión fija abandonada se guarda como `abandoned` con el efectivo real; la racha sólo cuenta `completed`.
- **`session_date` la deriva el backend** desde `startedAt` + `users.timezone`; el cliente nunca la envía.
- **Sin librería de charts**: barras, dona y heatmap en SVG/CSS propios para no sumar peso al bundle.
- **Heatmap con cinco bandas y cuatro umbrales**: 0 sin actividad o bajo el primer umbral, 4 desde el cuarto.
- **Tema oscuro (spec 002)**: `localStorage` y no la cuenta, para no tocar el esquema; Tailwind 4 con `@custom-variant dark` disparado por `data-theme` en `<html>`; script inline en `index.html` para cero destello.
- **Tema oscuro por mapa de clases**: Tailwind 4 compila los colores a variables CSS, así que re-mapear `.bg-white` / `.text-slate-900` bajo `:root[data-theme="dark"]` tematiza toda la app desde `index.css`, sin editar ~45 componentes.
- **Sesión larga (spec 003)**: TTL en segundos derivados de una sola constante (JWT y cookie no se desincronicen); refresh **sin rotación** para que dos pestañas no se deslogueen; renovación bajo demanda ante cualquier 401; guardado pendiente reconstruido desde el snapshot con el mismo `clientId`.
- **Notificación sin duplicados (spec 003)**: `apiRequest` avisa la restauración sólo en `/auth/login|register|refresh` exitosos; el `authEpoch` de `AuthContext` dispara el reintento de guardado, no el toast de error.
- **Reintento de guardado (spec 003)**: `payloadFromSnapshot` reconstruye el payload si se perdió la memoria; un `autoSaveRef` evita duplicados por el mismo `clientId` y el cambio de cuenta llama `resetSave()`.

## Aprendizajes y errores a evitar
- **Cotejaciones viejas (XAMPP / MySQL 5.x)**: `utf8mb4_0900_ai_ci` no existe y los `CHECK` no se aplican; usar MySQL 8.0.16+.
- **Día local**: nunca derivar la fecha con `toISOString()`; usar `client/src/lib/dates.js` y la zona IANA del usuario.
- **Vite con instancias duplicadas**: dos servidores (5173/5174) sirvieron módulos viejos; usar siempre `http://localhost:5173` y reiniciar Vite tras cambios grandes.
- **Límite de registro (5/h por IP)**: en desarrollo, reiniciar la API limpia el contador en memoria (tocando `server/src/app.js`).
- **`keyGenerator` de `express-rate-limit`**: todo `keyGenerator` propio debe pasar por `ipKeyGenerator` (normaliza IPv6 a /56); sin eso avisa `ERR_ERL_KEY_GEN_IPV6`.
- **Causa del logout en cronómetros largos**: la cookie `st_access` se borra sola al vencer, entonces llega `UNAUTHENTICATED` (no `TOKEN_EXPIRED`) y el cliente viejo no renovaba; además, la rotación del refresh revocaba todos los tokens si dos pestañas refrescaban a la vez.
- **Ediciones concurrentes**: varias llamadas `edit` sobre el mismo archivo en un mismo bloque se pueden sobrescribir; aplicarlas de a una y reverificar.
- **Gates CDP**: `clientId` debe ser UUID y las sesiones simuladas no deben solaparse;_timeout del shell puede matar los servidores de desarrollo, hay que relanzar `npm run dev`.

## Próximos pasos
1. Aceptación de la spec 003 por el usuario y commit/push autorizado (incluir todos los archivos de la 003; excluir `server/.env` y el cambio ajeno en `.opencode/commands/sdd-implement.md`).
2. Después de la 003: definir entorno de despliegue (P-08) y sincronizar `DB.sql` con la base real (P-09).
3. E2E automatizado opcional: hoy la validación es gate headless + checklist manual en `docs/QA.md`.
