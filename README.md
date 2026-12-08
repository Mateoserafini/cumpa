# Cumpa 🐾 — Plataforma Web de Adopción, Tránsito y Seguimiento Animal

> **Trabajo Final Integrador (Proyecto Final)** — Tecnicatura Universitaria en Programación a Distancia (TUPaD)  
> **Universidad Tecnológica Nacional (UTN)**

---

## 🔗 Accesos Rápidos

| Recurso | Enlace |
| :--- | :--- |
| **Aplicación Web (Frontend en Vercel)** | [https://cumpa.vercel.app/](https://cumpa.vercel.app/) |
| **API REST (Backend en Vercel)** | [https://cumpa-2dp6.vercel.app/](https://cumpa-2dp6.vercel.app/) · [Health check (`/health`)](https://cumpa-2dp6.vercel.app/health) |
| **Informe Final del TFI** | [Informe_Final_TFI_Cumpa_Grupo_195.pdf](./Documentacion/Entregables/Informe_Final_TFI_Cumpa_Grupo_195.pdf) *(versión PDF definitiva · [editable `.docx`](./Documentacion/Entregables/Informe_Final_TFI_Cumpa_Grupo_195.docx))* |
| **Video de Presentación Final** | [https://youtu.be/pB1uiBZF01Y](https://youtu.be/pB1uiBZF01Y) *(Presentación completa y demo en vivo — Grupo 195)* |
| **Repositorio GitHub** | [https://github.com/Mateoserafini/cumpa](https://github.com/Mateoserafini/cumpa) |

### 📚 Documentación del Repositorio
- **Documentación técnica viva:**
  - [Diagrama Entidad-Relación (ERD)](./Documentacion/Diagrama%20Entidad-Relacion.md) *(sincronizado con `server/prisma/schema.prisma`)*
  - [Catálogo de Endpoints de la API REST](./Documentacion/Endpoints_API.md)
- **Carpeta de entregables ([`Documentacion/Entregables/`](./Documentacion/Entregables/)):**
  - [Informe Final del TFI (PDF definitivo)](./Documentacion/Entregables/Informe_Final_TFI_Cumpa_Grupo_195.pdf) · [versión editable `.docx`](./Documentacion/Entregables/Informe_Final_TFI_Cumpa_Grupo_195.docx) — descripción actualizada del sistema efectivamente implementado, incluyendo el enlace al video final.
  - [1.ª Entrega — Propuesta Original (PDF)](./Documentacion/Entregables/1ra_Entrega_Propuesta_Original_TFI_Grupo_195.pdf) — propuesta inicial presentada el 30/08/2026 (conservada como histórico).
  - [2.ª Entrega — Diseño de Base de Datos y Módulos Backend](./Documentacion/Entregables/2da_Entrega_Diseno_DB_y_Modulos_Backend.md)
  - [2.ª Entrega — Diseño Modular Frontend](./Documentacion/Entregables/2da_Entrega_Diseno_Modular_Frontend.md)

---

## 👥 Información del Proyecto

- **Integrantes:**
  - Mateo Serafini
  - Gonzalo Vega
- **Grupo:** Nº 195
- **Carrera:** Tecnicatura Universitaria en Programación a Distancia (TUPaD) — UTN
- **Materia:** Proyecto Final / Trabajo Final Integrador (TFI)
- **Tutor:** Juan Ignacio Schiavonni
- **Año:** 2026

---

## 📑 Índice

1. [Descripción del Proyecto](#1-descripción-del-proyecto)
2. [Alcance Implementado y Trabajo Futuro](#2-alcance-implementado-y-trabajo-futuro)
3. [Stack Tecnológico y Arquitectura](#3-stack-tecnológico-y-arquitectura)
4. [Limitaciones Conocidas y Dependencias Externas](#4-limitaciones-conocidas-y-dependencias-externas)
5. [Estructura del Repositorio](#5-estructura-del-repositorio)
6. [Guía de Instalación y Ejecución Local](#6-guía-de-instalación-y-ejecución-local)
7. [Tests y Verificación](#7-tests-y-verificación)
8. [Despliegue (Vercel + Neon)](#8-despliegue-vercel--neon)

---

## 1. Descripción del Proyecto

### Problema
En Argentina existe una gran cantidad de personas dispuestas a adoptar o brindar tránsito temporario a animales que necesitan hogar. Sin embargo, hoy esa búsqueda ocurre de forma fragmentada en grupos de redes sociales y publicaciones informales no indexadas. Esto genera alta fricción para encontrar animales disponibles, desorganización en el contacto entre partes y pérdida frecuente del rastro sobre el bienestar del animal tras la adopción.

### Solución
**Cumpa** es una aplicación web que centraliza y ordena la conexión entre quienes publican animales en búsqueda de hogar (particulares, veterinarias, instituciones y refugios) y quienes desean adoptarlos o darles tránsito. Permite publicar mascotas con ficha detallada y fotos, explorar el catálogo con filtros combinados, gestionar postulaciones con respaldo en base de datos y correo electrónico, validar cuentas institucionales y sostener un seguimiento fotográfico post-adopción durante 6 meses.

### A quién va dirigido
- Particulares que rescataron o buscan hogar para un animal.
- Veterinarias con animales en situación de abandono o rescate.
- Instituciones y refugios de animales.
- Personas interesadas en adoptar o brindar tránsito temporario.

---

## 2. Alcance Implementado y Trabajo Futuro

### Efectivamente implementado en producción (MVP)
- **Registro y autenticación:** Email/contraseña con verificación obligatoria por correo, recuperación de contraseña, revocación de JWT (`tokenVersion`), rate limiting persistente (`RateLimitHit`) y login con Google OAuth 2.0 (`state` firmado con HMAC).
- **Perfiles y validación institucional:** Roles `PARTICULAR`, `VETERINARIA`, `INSTITUCION` y `ADMIN`. Las cuentas institucionales y veterinarias cargan razón social, CUIT (validado con algoritmo Módulo 11) y constancia privada, y requieren aprobación manual de un administrador antes de publicar.
- **Publicaciones y catálogo:** CRUD completo de publicaciones (1 a 5 fotos en Cloudinary), búsqueda por texto y filtros por ubicación (provincia/ciudad), especie, tamaño, sexo, edad y modalidad (`ADOPCION_DEFINITIVA`, `TRANSITO_TEMPORARIO` y `AMBAS`) con paginación.
- **Contactos y postulaciones:** Formulario de solicitud con envío de correos a ambas partes, persistencia en base de datos, bandeja de emitidas (`/contacts/my-applications`), bandeja consolidada de recibidas (`/contacts/received`) y aprobación atómica que actualiza el estado del animal y cancela postulaciones competidoras.
- **Seguimiento post-adopción:** Expediente automático de 6 reportes mensuales tras aprobarse una adopción/tránsito, carga mensual de foto y notas por el adoptante, revisión con feedback del tutor y alertas automáticas diarias mediante Vercel Cron Jobs ante mora o incumplimiento.
- **Panel de administración y moderación:** Revisión de instituciones pendientes con dictamen por email, gestión de denuncias comunitarias con sanciones atómicas (`BAN_USER` / `DELETE_ANIMAL`) y estadísticas globales.

### Fuera del alcance del MVP (evolución futura — v2)
- Donaciones e integración con Mercado Pago.
- Rendición de cuentas de instituciones donatarias.
- Chat interno en tiempo real entre usuarios.
- Funcionalidades clínicas específicas para veterinarias como actor diferenciado.

### Riesgos y mitigaciones implementadas

| Riesgo | Mitigación implementada |
| :--- | :--- |
| **Publicaciones falsas o abusos** | Sistema de denuncias sobre animales/usuarios y moderación reactiva con sanciones atómicas desde el panel admin. |
| **Instituciones no verificadas** | Carga obligatoria de razón social, CUIT válido (Módulo 11) y constancia privada; aprobación manual previa por `ADMIN`. |
| **Incumplimiento del seguimiento mensual** | Cron jobs diarios en Vercel (`/api/cron/followup-reminders` y `/api/cron/nightly-maintenance`) que envían recordatorios y escalan alertas al tutor. |
| **Pérdida de datos** | PostgreSQL gestionado en Neon con migraciones versionadas (Prisma Migrate), *soft delete* y bloqueo de `db:seed` contra producción/bases remotas. |
| **Ataques de fuerza bruta en entorno serverless** | Control persistente en tabla `RateLimitHit` (bloqueo temporal de 15 min tras 3 intentos fallidos de login). |
| **Cuentas con identidades falsas** | Verificación de email obligatoria al registrarse y Google OAuth 2.0 como alternativa verificada. |
| **Pérdida de correos de contacto por spam** | Persistencia de cada postulación en base de datos consultable desde las bandejas web del usuario. |

---

## 3. Stack Tecnológico y Arquitectura

### Frontend
- **Tecnologías:** React 18, TypeScript, Vite 6, Tailwind CSS 3, React Router v7, Axios.
- **Despliegue:** Vercel ([https://cumpa.vercel.app/](https://cumpa.vercel.app/)) — despliegue continuo desde la rama `production`, CDN global y encabezados de seguridad (CSP, `X-Frame-Options`, `COOP`, etc.) definidos en `client/vercel.json`. *(La propuesta original contemplaba Netlify.)*

### Backend
- **Tecnologías:** Node.js 20, Express 5, TypeScript, Prisma ORM 6, `bcryptjs`, `jsonwebtoken`, `passport-google-oauth20`, `express-validator`, `helmet`, `multer`, `nodemailer`.
- **Despliegue:** Vercel Serverless Functions (`server/api/index.ts`, [https://cumpa-2dp6.vercel.app/](https://cumpa-2dp6.vercel.app/)) con **Vercel Cron Jobs** autenticados por `CRON_SECRET` en `server/vercel.json`. *(La propuesta original contemplaba Render + Uptime Robot.)*

### Base de datos
- **Motor y plataforma:** PostgreSQL gestionado en **Neon**, modelado y migrado con Prisma (`server/prisma/schema.prisma` y `server/prisma/migrations/`).
- **Consideraciones:** Integridad referencial, transacciones atómicas, *soft delete* (`deletedAt`) en las entidades principales e índice único parcial para seguimientos activos.

### Almacenamiento de Multimedia y Correos
- **Multimedia:** **Cloudinary** para fotos de animales, reportes mensuales y almacenamiento privado de constancias de CUIT, evitando almacenar binarios en PostgreSQL o en el sistema de archivos efímero serverless.
- **Correos transaccionales:** **Nodemailer** sobre Gmail SMTP.

---

## 4. Limitaciones Conocidas y Dependencias Externas

- **Servicios externos en planes gratuitos:** La aplicación depende de cuotas y límites de los planes gratuitos de Vercel, Neon, Cloudinary y Gmail SMTP (incluyendo posibles *cold starts* en funciones serverless y límites diarios de envío de correos).
- **Modos fallback en desarrollo local:** Si no se configuran credenciales de Cloudinary en desarrollo local, el backend opera en modo fallback con URLs simuladas; si no se configura SMTP en local, los correos se imprimen en consola (modo mock). En producción el servidor exige Cloudinary configurado y nunca vuelca correos en los logs.
- **Cadencia de alertas:** Los recordatorios y alertas de mora del seguimiento post-adopción se ejecutan una vez por día mediante Vercel Cron Jobs (`0 12 * * *` y `5 3 * * *` UTC).
- **Validación en campo:** El sistema fue probado con tests automatizados y recorridos E2E manuales del equipo, sin un piloto productivo con refugios externos todavía.

---

## 5. Estructura del Repositorio

```text
cumpa/
├── .gitignore
├── README.md
├── Documentacion/
│   ├── Diagrama Entidad-Relacion.md
│   ├── Endpoints_API.md
│   └── Entregables/
│       ├── 1ra_Entrega_Propuesta_Original_TFI_Grupo_195.pdf
│       ├── 2da_Entrega_Diseno_DB_y_Modulos_Backend.md
│       ├── 2da_Entrega_Diseno_Modular_Frontend.md
│       ├── Informe_Final_TFI_Cumpa_Grupo_195.pdf
│       └── Informe_Final_TFI_Cumpa_Grupo_195.docx
├── client/
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   ├── config/
│   │   ├── context/
│   │   ├── features/
│   │   │   ├── admin/
│   │   │   ├── adoptions/
│   │   │   ├── auth/
│   │   │   ├── exploration/
│   │   │   ├── pets/
│   │   │   └── tracking/
│   │   ├── hooks/
│   │   ├── layouts/
│   │   ├── pages/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── types/
│   │   ├── utils/
│   │   ├── App.tsx
│   │   ├── index.css
│   │   └── main.tsx
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   ├── postcss.config.js
│   ├── tailwind.config.js
│   ├── tsconfig.json
│   ├── vercel.json        # SPA rewrites + headers de seguridad (CSP, etc.)
│   ├── vite.config.ts
│   └── vitest.config.ts
└── server/
    ├── api/
    │   └── index.ts       # Entrada serverless para Vercel
    ├── prisma/
    │   ├── migrations/    # Historial versionado del esquema (Prisma Migrate)
    │   ├── ERD.md
    │   ├── schema.prisma
    │   └── seed.ts
    ├── src/
    │   ├── config/
    │   ├── jobs/
    │   ├── middlewares/
    │   ├── modules/
    │   │   ├── admin/
    │   │   ├── animals/
    │   │   ├── auth/
    │   │   ├── contacts/
    │   │   ├── cron/
    │   │   ├── followups/
    │   │   ├── notifications/
    │   │   └── users/
    │   ├── utils/
    │   ├── __tests__/     # Tests (Vitest + Supertest, sin base real)
    │   └── index.ts
    ├── scripts/
    ├── vercel.json        # Funciones serverless y Vercel Cron Jobs
    ├── .env.example
    ├── .gitignore
    ├── package-lock.json
    ├── package.json
    ├── prisma.config.ts
    ├── tsconfig.json
    ├── tsconfig.test.json
    └── vitest.config.mts
```

---

## 6. Guía de Instalación y Ejecución Local

### Prerrequisitos
- Node.js (v22.12 o superior; requerido por Vitest 5 para ejecutar los tests)
- npm (v10 o superior)
- PostgreSQL local o instancia remota en Neon

### Backend (Server)
1. Navegar al directorio del servidor:
   ```bash
   cd server
   ```
2. Instalar dependencias:
   ```bash
   npm install
   ```
3. Configurar variables de entorno:
   ```bash
   cp .env.example .env
   # Completar DATABASE_URL y demás credenciales necesarias
   ```
4. Generar el cliente de Prisma y aplicar las migraciones a tu base local:
   ```bash
   npm run db:generate
   npm run db:deploy
   ```
   *(Opcional)* Cargar datos de prueba: `npm run db:seed`. El seed está bloqueado en producción y contra bases remotas salvo `ALLOW_SEED=1`.
5. Iniciar servidor en modo desarrollo:
   ```bash
   npm run dev
   ```
   El backend iniciará en `http://localhost:3000` (verificación de salud en `http://localhost:3000/health`).

### Frontend (Client)
1. Navegar al directorio del cliente:
   ```bash
   cd client
   ```
2. Instalar dependencias:
   ```bash
   npm install
   ```
3. Configurar variables de entorno:
   ```bash
   cp .env.example .env
   ```
4. Iniciar entorno de desarrollo:
   ```bash
   npm run dev
   ```
   La aplicación web estará disponible en `http://localhost:5173`.  
   Para probarla desde el celular en la misma red: `npm run dev -- --host`.

---

## 7. Tests y Verificación

El proyecto cuenta con **30 archivos de test y 340 casos de prueba automatizados** (16 archivos / 216 tests en backend y 14 archivos / 124 tests en frontend), ejecutados con **Vitest 5** (más Supertest en backend y Testing Library en frontend).

```bash
cd server && npm test && npm run typecheck && npm run typecheck:test
cd client && npm test && npx tsc -p tsconfig.app.json --noEmit
```

Los tests del backend usan un emulador en memoria de Prisma (`server/src/__tests__/mockDb.ts`), por lo que no necesitan una base de datos externa para ejecutarse.

Las dependencias de ambos proyectos se mantienen sin vulnerabilidades conocidas (`npm audit` → `found 0 vulnerabilities` en `server/` y `client/`). En el backend, `package.json` fija mediante `overrides` versiones parcheadas de `deepmerge-ts` y `effect` (dependencias internas de `prisma`).

---

## 8. Despliegue (Vercel + Neon)

- **Frontend** (`client/` → [https://cumpa.vercel.app/](https://cumpa.vercel.app/)): proyecto de Vercel con la variable `VITE_API_URL=https://cumpa-2dp6.vercel.app/api`. El build falla si falta.
- **Backend** (`server/` → [https://cumpa-2dp6.vercel.app/](https://cumpa-2dp6.vercel.app/)): proyecto de Vercel con las variables definidas en `server/.env.example` (`DATABASE_URL`, `JWT_SECRET` de 32+ caracteres, `FRONTEND_URL`, Google OAuth, Cloudinary, SMTP y `CRON_SECRET`).
- **Flujo de ramas:** el frontend se desarrolla en la rama `mateo` y el backend en `gonza`; ambas se integran en `develop`, que se promueve a `production` (rama desde la que despliega Vercel) y luego a `main`. Después de cada release, `README.md` y `Documentacion/` se actualizan también en `mateo` y `gonza` para que coincidan con `main`.
- **Base de datos (Neon):** el esquema se versiona con Prisma Migrate (`server/prisma/migrations`). Antes de desplegar código que cambie el esquema:
  ```bash
  cd server
  # Solo la primera vez, en una base que ya existía antes de las migraciones:
  npx prisma migrate resolve --applied 0_init
  # Aplicar las migraciones pendientes:
  npx prisma migrate deploy
  ```
