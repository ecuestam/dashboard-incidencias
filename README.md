# Cuadro de mando de incidencias a partir de flujos de correo electrónico

**Trabajo de Fin de Grado** — Enrique Cuesta Martín
Grado de Ingeniería Informática · Área de Desarrollo Web · Universitat Oberta de Catalunya

Aplicación web que procesa los correos de una cuenta corporativa —notificaciones de una plataforma de gestión de tickets distribuida entre varios proyectos— y los convierte en un **cuadro de mando interactivo**: agrupación por proyecto, código de colores por estado, filtrado multicriterio, historial de mensajes y resumen legible generado con inteligencia artificial **local**.

---

## Puesta en marcha

Requisitos: Docker Desktop (o Docker Engine + Compose v2), ~8 GB de RAM y ~15 GB de almacenamiento.

```bash
docker compose up --build -d
docker compose ps        # los tres servicios deben estar «healthy»
```

| Servicio | URL |
|----------|-----|
| **Frontend** (cuadro de mando) | http://localhost:8081 |
| **Backend** (API REST) | http://localhost:3000/api |
| **Módulo de IA** (Ollama + gemma2:2b) | http://localhost:8000/docs |

La primera construcción descarga el modelo `gemma2:2b` (≈1,6 GB) y lo incluye en la
imagen, por lo que los arranques posteriores son inmediatos y no requieren red.

### Cuentas de demostración

| Correo | Rol | Contraseña |
|--------|-----|------------|
| `admin@empresa.com` | Administrador | `demo1234` |
| `laura@empresa.com` | Gestor | `demo1234` |
| `carlos@empresa.com` | Gestor | `demo1234` |
| `maria@empresa.com` | Gestor | `demo1234` |
| `victor@empresa.com` | Gestor | `demo1234` |

> Cambiar `JWT_SECRET` y estas contraseñas antes de cualquier uso real.

### Órdenes habituales

```bash
docker compose up -d                # arranca de nuevo, sin reconstruir
docker compose logs -f backend      # registro del backend
docker compose logs -f modulo_ia    # registro de Ollama y de la API de IA
docker compose down                 # detener (conserva los datos)
docker compose down -v              # detener y borrar los volúmenes (datos + modelos)
docker compose restart backend      # reiniciar un componente
```

---

## Estructura del proyecto

```
dashboard-incidencias/
├── backend/                   API REST · Node.js 22 + Express 5 + TypeScript + SQLite
│   ├── src/
│   │   ├── config/            configuración por variables de entorno
│   │   ├── db/                esquema, conexión, migración, seed y carga del corpus
│   │   ├── domain/            tipos de dominio (Figuras 2 y 3 del plan)
│   │   ├── mail/              ProveedorCorreo + implementación mock + implementación Gmail
│   │   ├── middleware/        autenticación por rol, validación Zod, errores
│   │   ├── parsers/           extracción de ticket, proyecto y estado
│   │   ├── routes/            endpoints REST
│   │   ├── services/          lógica de negocio
│   │   └── utils/             fechas, texto, CSV, registro
│   ├── tests/                 87 pruebas (Vitest + Supertest)
│   └── Dockerfile             imagen en dos etapas: compila TypeScript y ejecuta la API
│
├── frontend/                  SPA · Angular 22 + TypeScript (Signals, zoneless)
│   ├── src/app/
│   │   ├── core/              modelos, servicios, guardas, interceptor
│   │   ├── features/          login, dashboard, detalle, usuarios, errores
│   │   ├── shared/            selector desplegable, pipes, componentes comunes
│   │   ├── app.ts             componente raíz: proyecta el enrutador
│   │   ├── app.config.ts      proveedores de Angular: enrutador, HTTP, interceptor, zoneless
│   │   └── app.routes.ts      rutas de la SPA y guardas de sesión y de rol
│   ├── nginx.conf             servidor estático + proxy inverso hacia /api y /ia
│   └── Dockerfile             imagen en dos etapas: compila la SPA y la sirve con nginx
│
├── modulo_ia/                 Módulo de IA · Ollama + gemma2:2b + FastAPI
│   ├── app/
│   │   ├── main.py            punto de entrada de la API del módulo de IA
│   │   ├── ollama_client.py   cliente HTTP del servidor de Ollama
│   │   ├── schemas.py         esquemas de entrada y salida de la API del módulo de IA
│   │   └── config.py          configuración del módulo de IA, leída de variables de entorno
│   ├── tests/                 9 pruebas (Pytest)
│   ├── entrypoint.sh          arranque de Ollama y de la API
│   └── Dockerfile             imagen autocontenida: Ollama, gemma2:2b y la API FastAPI
│
├── docker-compose.yml         orquestación de frontend, backend y módulo de IA
└── .env.example               plantilla de variables de entorno para Docker Compose
```

---

## API REST (resumen)

### Público

| Método | Ruta | Descripción |
|--------|------|-------------|
| `GET`  | `/api/salud` | Estado del servicio. |
| `POST` | `/api/auth/login` | Inicio de sesión. Devuelve `token` y `usuario`. |
| `POST` | `/api/ingesta` | Ingesta de un correo (**JSON o URL-encoded**). `201` / `202` / `400`. |
| `POST` | `/api/ingesta/lote` | Ingesta de varios correos. |
| `POST` | `/api/ingesta/mock` | Ejecuta el proveedor de correo simulado. |

### Requiere token (`Authorization: Bearer <token>`)

| Método | Ruta | Descripción |
|--------|------|-------------|
| `GET` | `/api/tickets` | Listado con filtros multicriterio. |
| `GET` | `/api/tickets/export.csv` | Exportación CSV del listado filtrado. |
| `GET` | `/api/tickets/:numero` | Detalle con el historial de mensajes. `:numero` es el número público (`1047` en `INC-1047`). |
| `POST` | `/api/tickets/:numero/asignar` | Asignación. El administrador asigna, reasigna o desasigna (`usuarioId: null`); un gestor sólo puede asignarse a sí mismo un ticket sin responsable. |
| `POST` | `/api/tickets/:numero/estado` | Cambio de estado. |
| `POST` | `/api/tickets/:numero/mensajes` | Añade un mensaje al historial. |
| `POST` | `/api/tickets/:numero/resumir` | Regenera el resumen de IA de cada mensaje. |
| `GET` | `/api/catalogos/proyectos` · `/estados` · `/usuarios` · `/estadisticas` | Catálogos y métricas. |
| `GET` | `/api/mensajes-erroneos` | Bandeja de correos no clasificables (administrador). |
| `GET` `POST` `PATCH` `DELETE` | `/api/usuarios` | Gestión de usuarios (administrador). |
| `GET` | `/api/ia/salud` · `POST /api/ia/resumir` | Puente con el módulo de IA. |

### Filtros de `/api/tickets`

`proyectoId` · `estadoId` · `grupo` · `asignadoId` (`sin_asignar` o id) · `desde` · `hasta` ·
`q` · `orden` · `dir` · `pagina` · `tamano`

El cuadro de mando filtra el estado por `grupo`, con tres etiquetas: **Abierto**
(`ABIERTO`), **En proceso/Pendiente** (`EN_PROCESO`) y **Resuelto/Cerrado** (`CERRADO`).
La pantalla de detalle está en `/tickets/<número>` (por ejemplo `/tickets/1047`) y el
resumen de IA se muestra como un párrafo, sin lista de puntos clave.

Todos se combinan entre sí (intersección, H-23).

---

## Pruebas

```bash
cd backend    && npm test            # 87 pruebas
cd frontend   && npm test            # 16 pruebas
cd modulo_ia  && ./.venv/bin/pytest tests -q   # 9 pruebas
```

Comprobaciones adicionales de calidad:

```bash
cd backend  && npm run typecheck && npm run lint && npm run build
cd frontend && npm run build
```

---

## Desarrollo sin Docker

```bash
# 1) Backend (http://localhost:3000)
cd backend
npm install
cp .env.example .env
npm run migrate && npm run seed && npm run ingesta:demo
npm run dev

# 2) Frontend (http://localhost:4200, con proxy de /api hacia :3000)
cd frontend && npm install && npm start

# 3) Módulo de IA (http://localhost:8000)
cd modulo_ia
python3 -m venv .venv && ./.venv/bin/pip install -r requirements.txt
OLLAMA_HOST=http://127.0.0.1:11434 ./.venv/bin/uvicorn app.main:app --port 8000
```

---

## Licencia y datos

Los datos de demostración son **inventados** y no contienen información personal real.
Las direcciones de correo (`@empresa.com`) son ficticias.

El trabajo se basa en el plan de trabajo `Plan de trabajo_Enrique Cuesta Martin.pdf` (CC BY-NC-SA 3.0).