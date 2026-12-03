---
trigger: always_on
description: Lee el plan de desarrollo del backend antes de iniciar cualquier tarea
---

Antes de planificar, escribir código o responder sobre cualquier cambio en este repositorio, **lee siempre** [`PLAN_BACKEND_HOTEL.md`](file:///home/gc/Documents/Hotel%20Proyecto/Backend/PLAN_BACKEND_HOTEL.md) en la raíz del proyecto.

- Respeta la arquitectura por capas (`server.js`, `src/app.js`, `src/config/`, `src/routes/`, `src/controllers/`, `src/services/`, `src/models/`, `src/middleware/`, `src/utils/`) y las convenciones CommonJS definidas en `PLAN_BACKEND_HOTEL.md`.
- Apóyate en `.agents/skills/hotel-backend-skill/SKILL.md` y sus `references/` para seguridad y patrones, pero usa **siempre** `src/config/prisma.js` y los nombres exactos de modelos/columnas/enums de `prisma/schema.prisma`.
- Actualiza los checkboxes de avance en `PLAN_BACKEND_HOTEL.md` cada vez que completes una fase o entregable.
