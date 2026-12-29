import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

@Injectable()
export class RlsContextService {
  constructor(private readonly dataSource: DataSource) {}

  async runAsUser<T>(userId: string, fn: (manager: EntityManager) => Promise<T>): Promise<T> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.current_user_id', $1, true)`, [userId]);
      return fn(manager);
    });
  }
}
