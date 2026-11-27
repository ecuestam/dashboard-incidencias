import { getConfig } from '../config/env.js';
import type { CorreoEntrada } from '../domain/types.js';
import { logger } from '../utils/logger.js';
import type {
  ListarCorreosOptions,
  ProveedorCorreo,
} from './proveedor.correo.js';

/**
 * Proveedor real de Gmail (API v1).
 *
 * Implementación completa contra `gmail.googleapis.com`, pero **desactivada
 * por defecto**: sólo se instancia cuando `MAIL_PROVIDER=gmail` y existen
 * credenciales OAuth. El proyecto se entrega y se demuestra con el
 * proveedor simulado, tal y como establece el plan de trabajo (§1.4) y la
 * petición explícita de usar un mock para las pruebas de Gmail.
 *
 * El flujo OAuth es el estándar "authorization code":
 *   1. `obtenerUrlAutorizacion()` → el usuario autoriza en Google.
 *   2. `canjearCodigo(code)`     → se obtiene un `access_token`.
 *   3. `listar()` / `obtener()`  → se consume la API de Gmail.
 */

const AMBITOS_GMAIL = 'https://www.googleapis.com/auth/gmail.readonly';
const ENDPOINT_TOKEN = 'https://oauth2.googleapis.com/token';
const ENDPOINT_AUTORIZACION = 'https://accounts.google.com/o/oauth2/v2/auth';
const ENDPOINT_GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';

interface TokenGmail {
  access_token: string;
  expires_in: number;
  obtained_at: number;
}

export class ProveedorGmail implements ProveedorCorreo {
  readonly nombre = 'gmail';

  private token: TokenGmail | null = null;

  constructor(
    private readonly clientId: string = getConfig().gmail.clientId,
    private readonly clientSecret: string = getConfig().gmail.clientSecret,
    private readonly redirectUri: string = getConfig().gmail.redirectUri,
    private readonly mailbox: string = getConfig().gmail.mailbox,
  ) {}

  /** URL de consentimento de Google con los parámetros del flujo OAuth. */
  obtenerUrlAutorizacion(estado?: string): string {
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: AMBITOS_GMAIL,
      access_type: 'offline',
      prompt: 'consent',
    });
    if (estado) params.set('state', estado);
    return `${ENDPOINT_AUTORIZACION}?${params.toString()}`;
  }

  /** Canjea el código de autorización por un token de acceso. */
  async canjearCodigo(codigo: string): Promise<void> {
    const respuesta = await fetch(ENDPOINT_TOKEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: codigo,
        client_id: this.clientId,
        client_secret: this.clientSecret,
        redirect_uri: this.redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    if (!respuesta.ok) {
      const detalle = await respuesta.text();
      logger.error('No se pudo canjear el código de autorización de Gmail', detalle);
      throw new Error(`Error canjeando el código OAuth: ${respuesta.status}`);
    }

    const datos = (await respuesta.json()) as { access_token: string; expires_in: number };
    this.token = {
      access_token: datos.access_token,
      expires_in: datos.expires_in,
      obtained_at: Date.now(),
    };
  }

  /** Permite inyectar un token ya obtenido (tests o uso sin navegador). */
  establecerToken(accessToken: string, expiresIn = 3600): void {
    this.token = {
      access_token: accessToken,
      expires_in: expiresIn,
      obtained_at: Date.now(),
    };
  }

  private tokenActivo(): string {
    if (!this.token) {
      throw new Error(
        'Gmail no está autenticado. Ejecuta antes el flujo OAuth o usa MAIL_PROVIDER=mock.',
      );
    }
    const caducado = Date.now() - this.token.obtained_at > this.token.expires_in * 1000;
    if (caducado) {
      throw new Error('El token de acceso de Gmail ha caducado. Renueva la autorización.');
    }
    return this.token.access_token;
  }

  async listar(opciones: ListarCorreosOptions = {}): Promise<CorreoEntrada[]> {
    const token = this.tokenActivo();
    const params = new URLSearchParams({ labelIds: this.mailbox, maxResults: '50' });
    if (opciones.desde) {
      params.set('q', `after:${new Date(opciones.desde).getTime() / 1000 | 0}`);
    }

    const respuesta = await fetch(`${ENDPOINT_GMAIL}/messages?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!respuesta.ok) {
      throw new Error(`Error listando mensajes de Gmail: ${respuesta.status}`);
    }

    const datos = (await respuesta.json()) as {
      messages?: Array<{ id: string }>;
    };

    const ids = (datos.messages ?? []).map((m) => m.id);
    const limite = opciones.limite ?? ids.length;
    const correos: CorreoEntrada[] = [];

    for (const id of ids.slice(0, limite)) {
      const correo = await this.obtener(id);
      if (correo) correos.push(correo);
    }

    return correos;
  }

  async obtener(id: string): Promise<CorreoEntrada | null> {
    const token = this.tokenActivo();
    const respuesta = await fetch(`${ENDPOINT_GMAIL}/messages/${id}?format=full`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!respuesta.ok) {
      logger.warn(`No se pudo obtener el mensaje de Gmail ${id}`, respuesta.status);
      return null;
    }
    return this.convertir(await respuesta.json());
  }

  /** Traduce el recurso `users.messages.get` de Gmail a `CorreoEntrada`. */
  private convertir(recurso: unknown): CorreoEntrada | null {
    const mensaje = recurso as {
      id?: string;
      internalDate?: string;
      payload?: {
        headers?: Array<{ name: string; value: string }>;
        parts?: unknown[];
        body?: { data?: string; mimeType?: string };
      };
    };

    const cabeceras = new Map(
      (mensaje.payload?.headers ?? []).map((h) => [h.name.toLowerCase(), h.value]),
    );

    const asunto = cabeceras.get('subject') ?? '';
    const remitenteCrudo = cabeceras.get('from') ?? '';
    const remitente = remitenteCrudo.match(/<([^>]+)>/)?.[1] ?? remitenteCrudo.trim();
    const nombre = remitenteCrudo.replace(/<[^>]+>/, '').replace(/["']/g, '').trim() || null;
    const etiquetas = (cabeceras.get('x-project') ?? '')
      .split(',')
      .map((e) => e.trim())
      .filter(Boolean);

    const cuerpo = this.extraerCuerpo(mensaje.payload);

    return {
      remitente_email: remitente,
      remitente_nombre: nombre,
      asunto,
      cuerpo,
      fecha: mensaje.internalDate ? new Date(Number(mensaje.internalDate)).toISOString() : null,
      etiquetas: etiquetas.length > 0 ? etiquetas : null,
      message_id: mensaje.id ?? null,
    };
  }

  private extraerCuerpo(payload: GmailPayload | undefined): string {
    if (!payload) return '';
    if (payload.body?.data) {
      return this.decodificar(payload.body.data);
    }
    for (const parte of payload.parts ?? []) {
      const p = parte as GmailPayload;
      if (p.mimeType === 'text/plain' && p.body?.data) {
        return this.decodificar(p.body.data);
      }
    }
    for (const parte of payload.parts ?? []) {
      const p = parte as GmailPayload;
      if (p.mimeType === 'text/html' && p.body?.data) {
        return this.decodificar(p.body.data);
      }
    }
    return '';
  }

  private decodificar(base64url: string): string {
    const normalizado = base64url.replace(/-/g, '+').replace(/_/g, '/');
    const relleno = normalizado.padEnd(normalizado.length + ((4 - (normalizado.length % 4)) % 4), '=');
    return Buffer.from(relleno, 'base64').toString('utf8');
  }
}

interface GmailPayload {
  mimeType?: string;
  body?: { data?: string };
  parts?: unknown[];
}
