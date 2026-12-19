import type { Queryable } from '../pool.js';

export interface LiveSession {
  userId: string;
  firstName: string;
}

export interface SessionRepositoryLike {
  create(tokenHash: string, userId: string): Promise<void>;
  findLive(tokenHash: string): Promise<LiveSession | null>;
  deleteByHash(tokenHash: string): Promise<void>;
  purgeExpired(): Promise<void>;
}

export class SessionRepository implements SessionRepositoryLike {
  constructor(private readonly db: Queryable) {}

  /** `expires_at` is written once here (fixed 1 hour, no sliding renewal: FR-035). */
  async create(tokenHash: string, userId: string): Promise<void> {
    await this.db.query(
      "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')",
      [tokenHash, userId],
    );
  }

  async findLive(tokenHash: string): Promise<LiveSession | null> {
    const r = await this.db.query<{ user_id: string; first_name: string }>(
      `SELECT s.user_id, u.first_name
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [tokenHash],
    );
    const row = r.rows[0];
    return row ? { userId: row.user_id, firstName: row.first_name } : null;
  }

  async deleteByHash(tokenHash: string): Promise<void> {
    await this.db.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
  }

  async purgeExpired(): Promise<void> {
    await this.db.query('DELETE FROM sessions WHERE expires_at <= now()');
  }
}
