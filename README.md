# Kinflow

**Kinflow** es el software para gimnasios, boxes y centros de entrenamiento: reservas con lista de espera, socios y cuotas con avisos automáticos, clases y entreno del día, marcas, tienda y una app con la marca de cada gimnasio.

- Web: https://kinflow.es
- Demo: https://kinflow.es/demo
- Contacto: hola.kinflow@gmail.com

---

## Cómo funciona

- **Gimnasios reales:** cada gimnasio se registra en kinflow.es (14 días de prueba del plan Pro). Los datos y los accesos viven en **Supabase** (región UE). Ver [`supabase/README.md`](./supabase/README.md).
- **Demo:** kinflow.es/demo funciona entero en el navegador, con datos inventados.
- **Marca blanca:** cada gimnasio tiene su enlace `kinflow.es/b/<dirección>`, su logo, su color y su icono de app.
- **Publicación:** Vercel publica kinflow.es automáticamente con cada cambio en `main`.

---

## Stack

| Capa | Tecnología |
| --- | --- |
| Framework | TanStack Start v1 con React 19 y SSR listo |
| Bundler | Vite 8 con `@tailwindcss/vite` |
| Router | TanStack Router file-based en `src/routes/` |
| Estado servidor | TanStack Query |
| UI | Tailwind CSS v4, shadcn/ui, Lucide con `strokeWidth={1.5}` |
| Formularios | React Hook Form + Zod |
| Gráficas | Recharts (carga perezosa) |
| Animación | Framer Motion (uso sutil) |
| Persistencia | `localStorage` con patrón Repository tipado |
| Autenticación demo | SHA-256 con Web Crypto API |
| Notificaciones | `sonner` (toasts) y campana interna |
| Package manager | Bun 1.x recomendado, compatible con npm y pnpm |

---

## Requisitos

- Node.js 20 o superior, o Bun 1.x.
- Un navegador moderno (Chrome, Firefox, Edge, Safari).

---

## Instalación local

```bash
bun install
bun run dev
```

El servidor de desarrollo arranca en `http://localhost:5173`. En el primer arranque la aplicación se auto siembra con dos boxes demo, planes, socios, WODs y notificaciones. No hay que configurar nada.

Para volver a un estado limpio: **Configuración > Datos > "Eliminar datos de demostración"** o borra el `localStorage` del dominio.

---

## Scripts

| Script | Descripción |
| --- | --- |
| `bun run dev` | Servidor de desarrollo con HMR |
| `bun run build` | Build de producción |
| `bun run build:dev` | Build en modo desarrollo con sourcemaps completos |
| `bun run preview` | Sirve el build de producción localmente |
| `bun run lint` | ESLint sobre todo el proyecto |
| `bun run format` | Prettier `--write` |

Para el typecheck estricto:

```bash
bunx tsgo --noEmit
```

---

## Estructura del proyecto

```
src/
├── config/company.ts         Datos legales y créditos (fuente única)
├── contexts/                 AuthContext y otros providers
├── hooks/                    useRole, useModules, useRequireModule
├── lib/
│   ├── constants.ts          TTLs, límites, ventanas por defecto
│   ├── date.ts               Utilidades en horario local
│   ├── format.ts             Formato de dinero, tiempo, números
│   ├── crypto.ts             SHA-256, OTP y códigos de invitación
│   ├── image.ts              Compresión canvas antes de base64
│   ├── themes.ts             5 temas mediante CSS variables
│   ├── data-bus.ts           CustomEvent para refresco de UI
│   ├── seed.ts               Seed idempotente al arranque
│   ├── services/             Lógica de negocio
│   └── storage/
│       ├── db.ts             Wrapper sobre localStorage
│       ├── session.ts        Sesión del usuario
│       ├── superadmins.ts    Super sesión aparte
│       └── repositories/     CRUD tipado por colección
├── components/
│   ├── landing/              Secciones de la landing pública
│   ├── layout/               AppLayout, Sidebar, Header, MobileNav
│   ├── auth, booking, classes, feed, members, prs, wods
│   ├── config, dashboard, health, legal, notifications, onboarding
│   ├── theme, socios
│   └── ui/                   shadcn/ui
├── routes/                   File-based routing
└── types/index.ts            Entidades del dominio
```

Rutas públicas: `/`, `/login`, `/registro`, `/recuperar`, `/invitacion/$code`, `/legal/privacidad`, `/legal/cookies`, `/legal/terminos`, `/legal/aviso-legal`.

Rutas autenticadas: `/dashboard`, `/feed`, `/reservas`, `/clases`, `/socios`, `/prs`, `/retos`, `/rutinas`, `/tienda`, `/mi-cuenta`, `/configuracion`, `/onboarding/owner`, `/onboarding/member`.

Ruta de super admin: `/admin`.

---

## Demo

Entra en https://kinflow.es/demo y elige cómo verla: como dueña del gimnasio, como coach o como socio. No hace falta contraseña.

---

## Documentación

- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md): arquitectura, capa de datos, roles, multitenancy, theming y componentes clave.
- [`docs/CONTRIBUTING.md`](./docs/CONTRIBUTING.md): guía de contribución, convenciones y flujo Lovable + GitHub.
- [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md): despliegue, rollback y checklist previa a publicar.

---

## Créditos

Kinflow parte de la plantilla FitBox de [Vivir de IA](https://vivirdeia.com) y está desarrollado con [Lovable](https://lovable.dev) y Claude.
