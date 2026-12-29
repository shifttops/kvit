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

const FORBIDDEN_BUILTIN_ROLES = [
  'pg_read_all_data',
  'pg_write_all_data',
  'pg_execute_server_program',
] as const;

interface RoleCheckRow {
  current_user: string;
  rolsuper: boolean;
  rolbypassrls: boolean;
  privileged_roles: string[];
}

interface TableRlsRow {
  relname: string;
  relrowsecurity: boolean;
  relforcerowsecurity: boolean;
  is_owner: boolean;
  is_member_of_owner: boolean;
  owner_name: string;
}

interface PolicyRow {
  tablename: string;
  policyname: string;
  permissive: string;
  qual: string | null;
  with_check: string | null;
}

function isTautologyExpression(expr: string | null): boolean {
  if (expr === null) return false;
  return expr.replace(/[()\s]/g, '').toLowerCase() === 'true';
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
      `SELECT
         current_user,
         r.rolsuper,
         r.rolbypassrls,
         ARRAY(
           SELECT pr.rolname
           FROM pg_roles pr
           WHERE pr.rolname = ANY($1::text[])
             AND pg_has_role(current_user, pr.oid, 'MEMBER')
         ) AS privileged_roles
       FROM pg_roles r
       WHERE r.rolname = current_user`,
      [FORBIDDEN_BUILTIN_ROLES]
    )) as RoleCheckRow[];
    const role = roleRows[0];

    const tableRows = (await this.dataSource.query(
      `SELECT
         c.relname,
         c.relrowsecurity,
         c.relforcerowsecurity,
         (c.relowner = r.oid) AS is_owner,
         pg_has_role(current_user, c.relowner, 'MEMBER') AS is_member_of_owner,
         pg_get_userbyid(c.relowner) AS owner_name
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       JOIN pg_roles r ON r.rolname = current_user
       WHERE n.nspname = 'public'
         AND c.relkind = 'r'
         AND c.relname = ANY($1::text[])`,
      [RLS_PROTECTED_TABLES]
    )) as TableRlsRow[];

    const policyRows = (await this.dataSource.query(
      `SELECT tablename, policyname, permissive, qual, with_check
       FROM pg_policies
       WHERE schemaname = 'public'
         AND tablename = ANY($1::text[])`,
      [RLS_PROTECTED_TABLES]
    )) as PolicyRow[];

    const tableMap = new Map(tableRows.map((row) => [row.relname, row]));
    const missingForceRls = RLS_PROTECTED_TABLES.filter((table) => {
      const row = tableMap.get(table);
      return !row || !row.relrowsecurity || !row.relforcerowsecurity;
    });
    const ownedTables = tableRows.filter((row) => row.is_owner).map((row) => row.relname);
    const ownerMemberTables = tableRows
      .filter((row) => !row.is_owner && row.is_member_of_owner)
      .map((row) => `${row.relname} (owner=${row.owner_name})`);

    const policyCountByTable = new Map<string, number>();
    const tautologyPolicies: string[] = [];
    for (const policy of policyRows) {
      policyCountByTable.set(policy.tablename, (policyCountByTable.get(policy.tablename) ?? 0) + 1);
      if (
        policy.permissive.toUpperCase() === 'PERMISSIVE' &&
        (isTautologyExpression(policy.qual) || isTautologyExpression(policy.with_check))
      ) {
        tautologyPolicies.push(`${policy.tablename}.${policy.policyname}`);
      }
    }
    const tablesWithoutPolicies = RLS_PROTECTED_TABLES.filter(
      (table) => (policyCountByTable.get(table) ?? 0) === 0
    );

    const issues: string[] = [];

    if (!role) {
      issues.push('Unable to resolve current PostgreSQL role from pg_roles');
    } else {
      if (role.rolsuper || role.rolbypassrls) {
        issues.push(
          `PostgreSQL runtime role "${role.current_user}" bypasses RLS (rolsuper=${role.rolsuper}, rolbypassrls=${role.rolbypassrls})`
        );
      }
      if (Array.isArray(role.privileged_roles) && role.privileged_roles.length > 0) {
        issues.push(
          `PostgreSQL runtime role "${role.current_user}" is a member of privileged roles: ${role.privileged_roles.join(', ')}`
        );
      }
    }

    if (missingForceRls.length > 0) {
      issues.push(
        `Tables missing ENABLE + FORCE ROW LEVEL SECURITY: ${missingForceRls.join(', ')}`
      );
    }

    if (ownedTables.length > 0) {
      issues.push(
        `Runtime role "${role?.current_user ?? 'unknown'}" owns RLS-protected tables: ${ownedTables.join(', ')}`
      );
    }

    if (ownerMemberTables.length > 0) {
      issues.push(
        `Runtime role "${role?.current_user ?? 'unknown'}" is a member of table owner roles: ${ownerMemberTables.join(', ')}`
      );
    }

    if (tablesWithoutPolicies.length > 0) {
      issues.push(
        `Tables missing active RLS policies in pg_policies: ${tablesWithoutPolicies.join(', ')}`
      );
    }

    if (tautologyPolicies.length > 0) {
      issues.push(
        `Permissive tautology RLS policies (qual/with_check = true) detected: ${tautologyPolicies.join(', ')}`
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
      `PostgreSQL RLS verified: role="${role.current_user}" (nosuperuser, nobypassrls, non-owner, no privileged memberships), FORCE RLS & policies active on ${RLS_PROTECTED_TABLES.join(', ')}`
    );
  }
}
