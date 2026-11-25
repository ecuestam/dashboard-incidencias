import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';

loadDotenv();

export type MailProviderName = 'mock' | 'gmail';
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface GmailConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  mailbox: string;
}

export interface AppConfig {
  port: number;
  host: string;
  nodeEnv: string;
  logLevel: LogLevel;
  dbPath: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  timezone: string;
  corsOrigins: string[];
  ingestaApiKey: string | null;
  mailProvider: MailProviderName;
  mailMockFixtures: string;
  gmail: GmailConfig;
  iaEnabled: boolean;
  moduloIaUrl: string;
  moduloIaTimeoutMs: number;
  moduloIaModelo: string;
  iaMaxCaracteres: number;
}

function int(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'si', 'sí'].includes(value.trim().toLowerCase());
}

function list(value: string | undefined, fallback: string[]): string[] {
  if (!value) return fallback;
  const parsed = value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  return parsed.length > 0 ? parsed : fallback;
}

/**
 * Convierte una duración textual ("8h", "30m", "3600") en segundos.
 * Se usa para el TTL del token JWT, que la librería exige en segundos.
 */
export function duracionASegundos(valor: string, porDefecto = 28_800): number {
  const coincidencia = /^(\d+)\s*([smhd])?$/i.exec(valor.trim());
  if (!coincidencia) return porDefecto;
  const cantidad = Number(coincidencia[1]);
  const unidad = (coincidencia[2] ?? 's').toLowerCase();
  const factores: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86_400 };
  return cantidad * (factores[unidad] ?? 1);
}

let cached: AppConfig | null = null;

export function getConfig(): AppConfig {
  if (cached) return cached;

  const nodeEnv = process.env['NODE_ENV'] ?? 'development';

  cached = {
    port: int(process.env['PORT'], 3000),
    host: process.env['HOST'] ?? '0.0.0.0',
    nodeEnv,
    logLevel: (process.env['LOG_LEVEL'] as LogLevel | undefined) ?? 'info',
    dbPath: resolve(process.env['DB_PATH'] ?? './data/tfg.db'),
    jwtSecret: process.env['JWT_SECRET'] ?? 'secreto-de-desarrollo-no-usar-en-produccion',
    jwtExpiresIn: process.env['JWT_EXPIRES_IN'] ?? '8h',
    timezone: process.env['TZ'] ?? 'Europe/Madrid',
    corsOrigins: list(process.env['CORS_ORIGINS'], [
      'http://localhost:4200',
      'http://localhost:8080',
    ]),
    ingestaApiKey: process.env['INGESTA_API_KEY']?.trim() || null,
    mailProvider: (process.env['MAIL_PROVIDER'] as MailProviderName | undefined) ?? 'mock',
    mailMockFixtures: resolve(
      process.env['MAIL_MOCK_FIXTURES'] ?? './src/mocks/emails/credenciales.json',
    ),
    gmail: {
      clientId: process.env['GMAIL_CLIENT_ID'] ?? '',
      clientSecret: process.env['GMAIL_CLIENT_SECRET'] ?? '',
      redirectUri: process.env['GMAIL_REDIRECT_URI'] ?? '',
      mailbox: process.env['GMAIL_MAILBOX'] ?? 'INBOX',
    },
    iaEnabled: bool(process.env['IA_ENABLED'], true),
    moduloIaUrl: (process.env['MODULO_IA_URL'] ?? 'http://localhost:8000').replace(/\/+$/, ''),
    moduloIaTimeoutMs: int(process.env['MODULO_IA_TIMEOUT_MS'], 120_000),
    moduloIaModelo: process.env['MODULO_IA_MODELO'] ?? 'gemma2:2b',
    iaMaxCaracteres: int(process.env['IA_MAX_CARACTERES'], 4000),
  };

  return cached;
}

/** Sólo para tests: fuerza la recarga de la configuración. */
export function resetConfig(): void {
  cached = null;
}
