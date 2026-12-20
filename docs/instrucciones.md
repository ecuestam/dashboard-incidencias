# Instrucciones de instalación y puesta en marcha

Estas instrucciones permiten configurar el entorno y ejecutar la aplicación a partir del código fuente entregado. Todo el software necesario es gratuito.

La forma más sencilla es usar **Docker**. No hace falta instalar Node.js, Python, SQLite ni el modelo de IA por separado.

## 1. Requisitos

- Equipo de 64 bits, **~8 GB de RAM** y **~15 GB** de disco libre.
- Conexión a Internet en la primera ejecución.
- Navegador web (Chrome, Firefox, Edge o Safari).
- **Docker** con Compose:
  - Windows y macOS: [Docker Desktop](https://www.docker.com/products/docker-desktop/)
  - Linux: [Docker Desktop](https://www.docker.com/products/docker-desktop/) o [Docker Engine](https://docs.docker.com/engine/install/) con el plugin Compose.

Compruebe la instalación:

```bash
docker --version
docker compose version
```

## 2. Preparar el código

1. Descomprima o copie la carpeta del proyecto.
2. Abra una terminal y entre en esa carpeta:

```bash
cd dashboard-incidencias
```

Deben estar presentes `docker-compose.yml`, `backend/package-lock.json` y `frontend/package-lock.json`.

No es obligatorio crear un fichero `.env`: Docker Compose ya trae una configuración válida para probar la aplicación. El correo se simula con datos de demostración; no hace falta Gmail.

## 3. Arrancar

Con Docker en ejecución:

```bash
docker compose up --build -d
```

La primera vez puede tardar varios minutos: se descargan las imágenes, el modelo `gemma2:2b` y se cargan los tickets de demostración.

Compruebe que los tres servicios están en marcha:

```bash
docker compose ps
```

Deben aparecer `tfg-modulo-ia`, `tfg-backend` y `tfg-frontend` como `healthy`. Si el backend sigue en `starting`, espere un poco y vuelva a consultar.

## 4. Probar la aplicación

Abra [http://localhost:8081](http://localhost:8081) e inicie sesión:

| Correo | Rol | Contraseña |
|--------|-----|------------|
| `admin@empresa.com` | Administrador | `demo1234` |
| `laura@empresa.com` | Gestor | `demo1234` |
| `carlos@empresa.com` | Gestor | `demo1234` |
| `maria@empresa.com` | Gestor | `demo1234` |
| `victor@empresa.com` | Gestor | `demo1234` |

Debe verse el cuadro de mando con tickets agrupados por proyecto. Al abrir un ticket se muestra el historial y el resumen generado por IA.

Otras direcciones útiles:

- API: [http://localhost:3000/api/salud](http://localhost:3000/api/salud)
- Módulo de IA: [http://localhost:8000/docs](http://localhost:8000/docs)

## 5. Detener y volver a arrancar

```bash
docker compose down          # detiene y conserva los datos
docker compose down -v       # detener y borrar los volúmenes (datos + modelos)
docker compose up -d         # arranca de nuevo, sin reconstruir
docker compose up --build -d # reconstruye si ha cambiado el código y arranca
```

## 6. Si algo falla

- **Docker no responde:** abra Docker Desktop (o arranque el servicio de Docker en Linux) y espere a que el motor esté en marcha.
- **Un puerto está ocupado:** libere `8081`, `3000` y `8000`, o detenga una ejecución anterior con `docker compose down`.
- **El primer arranque tarda:** es normal. Siga el progreso con `docker compose logs -f backend`.
- **Falla la construcción con `npm ci`:** faltan los ficheros `package-lock.json` del backend o del frontend.
