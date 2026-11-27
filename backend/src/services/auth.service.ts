import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { Db } from '../db/connection.js';
import { getConfig, duracionASegundos } from '../config/env.js';
import type { Rol, Usuario, UsuarioPublico } from '../domain/types.js';
import { logger } from '../utils/logger.js';
import { obtenerUsuario, obtenerUsuarioPorCorreo } from './repositorio.referencia.js';

/**
 * Servicio de autenticación y usuarios (H-31, H-32, y módulo de gestión de
 * usuarios del administrador).
 *
 * Las contraseñas se almacenan con bcrypt (hash + sal). La sesión se
 * transporta con un JWT firmado: suficiente para el alcance del proyecto y
 * coherente con la statelessness del frontend SPA.
 */

export interface Credenciales {
  correo: string;
  password: string;
}

export interface SesionUsuario {
  token: string;
  usuario: UsuarioPublico;
}

export interface TokenDecodificado {
  uid: number;
  correo: string;
  rol: Rol;
  nombre: string;
}

export class ServicioAuth {
  constructor(private readonly db: Db) {}

  /** Valida las credenciales y emite el token de sesión. */
  async login(credenciales: Credenciales): Promise<SesionUsuario | null> {
    const usuario = obtenerUsuarioPorCorreo(this.db, credenciales.correo);
    if (!usuario || usuario.activo !== 1) {
      logger.warn('Intento de acceso con correo no registrado o inactivo', {
        correo: credenciales.correo,
      });
      return null;
    }

    const coincide = await bcrypt.compare(credenciales.password, usuario.password);
    if (!coincide) {
      logger.warn('Intento de acceso con contraseña incorrecta', { correo: usuario.correo });
      return null;
    }

    const token = this.emitirToken(usuario);
    return { token, usuario: this.aPublico(usuario) };
  }

  emitirToken(usuario: Usuario): string {
    const config = getConfig();
    const payload = {
      uid: usuario.id,
      correo: usuario.correo,
      rol: usuario.rol,
      nombre: usuario.nombre,
    };
    return jwt.sign(payload, config.jwtSecret, {
      expiresIn: duracionASegundos(config.jwtExpiresIn),
      subject: String(usuario.id),
    });
  }

  /** Verifica un token y devuelve su contenido, o `null` si no es válido. */
  verificarToken(token: string): TokenDecodificado | null {
    try {
      const payload = jwt.verify(token, getConfig().jwtSecret);
      if (typeof payload !== 'object' || payload === null) return null;
      const datos = payload as jwt.JwtPayload & Partial<TokenDecodificado>;
      const uid = Number(datos['uid'] ?? datos['sub']);
      if (!Number.isFinite(uid)) return null;
      return {
        uid,
        correo: String(datos['correo'] ?? ''),
        rol: (datos['rol'] as Rol) ?? 'GESTOR',
        nombre: String(datos['nombre'] ?? ''),
      };
    } catch {
      return null;
    }
  }

  /** Devuelve el usuario asociado a un token verificado. */
  usuarioDesdeToken(token: string): UsuarioPublico | null {
    const payload = this.verificarToken(token);
    if (!payload) return null;
    const usuario = obtenerUsuario(this.db, payload.uid);
    if (!usuario || usuario.activo !== 1) return null;
    return this.aPublico(usuario);
  }

  aPublico(usuario: Usuario): UsuarioPublico {
    return {
      id: usuario.id,
      nombre: usuario.nombre,
      correo: usuario.correo,
      rol: usuario.rol,
      activo: usuario.activo,
      fecha_creacion: usuario.fecha_creacion,
    };
  }

  /** Crea un usuario con la contraseña cifrada (alta desde el panel de gestión). */
  async crearUsuario(datos: {
    nombre: string;
    correo: string;
    rol: Rol;
    password: string;
  }): Promise<UsuarioPublico> {
    const hash = await bcrypt.hash(datos.password, 10);
    const info = this.db
      .prepare(
        `INSERT INTO usuarios (nombre, correo, rol, password, activo)
         VALUES (?, ?, ?, ?, 1)`,
      )
      .run(datos.nombre, datos.correo.trim().toLowerCase(), datos.rol, hash);

    const usuario = obtenerUsuario(this.db, Number(info.lastInsertRowid))!;
    return this.aPublico(usuario);
  }

  async actualizarUsuario(
    id: number,
    cambios: { nombre?: string; correo?: string; rol?: Rol; password?: string; activo?: boolean },
  ): Promise<UsuarioPublico | null> {
    const usuario = obtenerUsuario(this.db, id);
    if (!usuario) return null;

    const nombre = cambios.nombre ?? usuario.nombre;
    const correo = (cambios.correo ?? usuario.correo).trim().toLowerCase();
    const rol = cambios.rol ?? usuario.rol;
    const activo = cambios.activo === undefined ? usuario.activo : cambios.activo ? 1 : 0;
    const password = cambios.password
      ? await bcrypt.hash(cambios.password, 10)
      : usuario.password;

    this.db
      .prepare(
        'UPDATE usuarios SET nombre = ?, correo = ?, rol = ?, password = ?, activo = ? WHERE id = ?',
      )
      .run(nombre, correo, rol, password, activo, id);

    return this.aPublico(obtenerUsuario(this.db, id)!);
  }

  /** Elimina un usuario. Si tenía tickets asignados, los deja sin asignar. */
  eliminarUsuario(id: number): boolean {
    const usuario = obtenerUsuario(this.db, id);
    if (!usuario) return false;
    this.db.prepare('UPDATE tickets SET usuario_id = NULL WHERE usuario_id = ?').run(id);
    this.db.prepare('DELETE FROM usuarios WHERE id = ?').run(id);
    return true;
  }
}
