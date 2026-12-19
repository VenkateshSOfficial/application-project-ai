import type { Queryable } from '../pool.js';

export interface UserRecord {
  id: string;
  firstName: string;
  passwordHash: string;
}

export interface NewUser {
  firstName: string;
  lastName: string;
  email: string;
  passwordHash: string;
}

export interface UserRepositoryLike {
  create(user: NewUser): Promise<{ id: string }>;
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<{ id: string; firstName: string } | null>;
}

interface UserRow {
  id: string;
  first_name: string;
  password_hash: string;
}

export class UserRepository implements UserRepositoryLike {
  constructor(private readonly db: Queryable) {}

  async create(u: NewUser): Promise<{ id: string }> {
    const r = await this.db.query<{ id: string }>(
      'INSERT INTO users (first_name, last_name, email, password_hash) VALUES ($1, $2, $3, $4) RETURNING id',
      [u.firstName, u.lastName, u.email, u.passwordHash],
    );
    return { id: r.rows[0]!.id };
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const r = await this.db.query<UserRow>(
      'SELECT id, first_name, password_hash FROM users WHERE email = $1',
      [email],
    );
    const row = r.rows[0];
    return row ? { id: row.id, firstName: row.first_name, passwordHash: row.password_hash } : null;
  }

  async findById(id: string): Promise<{ id: string; firstName: string } | null> {
    const r = await this.db.query<{ id: string; first_name: string }>(
      'SELECT id, first_name FROM users WHERE id = $1',
      [id],
    );
    const row = r.rows[0];
    return row ? { id: row.id, firstName: row.first_name } : null;
  }
}
