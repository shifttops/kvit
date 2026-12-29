import { Injectable, Logger, type OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';

const RLS_PROTECTED_TABLES = [
  'groups',
  'group_members',
  'expenses',
  'expense_shares',
  'settlements',
] as const;

interface RoleCheckRow {
  current_user: string;
  rolsuper: boolean;
  rolbypassrls: boolean;
}

interface TableRlsRow {
  relname: string;
  relrowsecurity: boolean;
  relforcerowsecurity: boolean;
}

@Injectable()
export class RlsStartupCheckService implements OnModuleInit {
  private readonly logger = new Logger(RlsStartupCheckService.name);

  constructor(
    private readonly dataSource: DataSource,
    @Optional() private readonly config?: ConfigService
  ) {}

  async onModuleInit(): Promise<void> {
    const nodeEnv = this.config?.get<string>('NODE_ENV') ?? process.env.NODE_ENV;
    const enforceRlsRole =
      this.config?.get<string>('ENFORCE_RLS_ROLE') ?? process.env.ENFORCE_RLS_ROLE;
    const strict = nodeEnv === 'production' || enforceRlsRole === 'true';

    const roleRows = (await this.dataSource.query(
      `SELECT current_user, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`
    )) as RoleCheckRow[];
    const role = roleRows[0];

    const tableRows = (await this.dataSource.query(
      `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND c.relkind = 'r'
         AND c.relname = ANY($1::text[])`,
      [RLS_PROTECTED_TABLES]
    )) as TableRlsRow[];

    const tableMap = new Map(tableRows.map((row) => [row.relname, row]));
    const missingForceRls = RLS_PROTECTED_TABLES.filter((table) => {
      const row = tableMap.get(table);
      return !row || !row.relrowsecurity || !row.relforcerowsecurity;
    });

    const issues: string[] = [];

    if (!role) {
      issues.push('Unable to resolve current PostgreSQL role from pg_roles');
    } else if (role.rolsuper || role.rolbypassrls) {
      issues.push(
        `PostgreSQL runtime role "${role.current_user}" bypasses RLS (rolsuper=${role.rolsuper}, rolbypassrls=${role.rolbypassrls})`
      );
    }

    if (missingForceRls.length > 0) {
      issues.push(
        `Tables missing ENABLE + FORCE ROW LEVEL SECURITY: ${missingForceRls.join(', ')}`
      );
    }

    if (issues.length > 0) {
      const message = `PostgreSQL RLS verification failed: ${issues.join('; ')}`;
      if (strict) {
        this.logger.error(message);
        throw new Error(message);
      }
      this.logger.warn(`${message} (allowed only outside production when ENFORCE_RLS_ROLE!=true)`);
      return;
    }

    this.logger.log(
      `PostgreSQL RLS verified: role="${role.current_user}" (nosuperuser, nobypassrls), FORCE RLS active on ${RLS_PROTECTED_TABLES.join(', ')}`
    );
  }
}
