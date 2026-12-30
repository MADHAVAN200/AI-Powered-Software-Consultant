import type { Database } from "./types";

type PublicSchema = Database["public"];
type TableName = keyof PublicSchema["Tables"];
type Row<T extends TableName> = PublicSchema["Tables"][T]["Row"];
type Insert<T extends TableName> = PublicSchema["Tables"][T]["Insert"];
type Update<T extends TableName> = PublicSchema["Tables"][T]["Update"];

import * as storage from '../../backend/src/config/db.js';
let initialization: Promise<void> | null = null;
async function getDb() {
  if (!initialization) initialization = storage.ensureIndexes().catch(error => { initialization = null; throw error; });
  await initialization;
  return { prepare: (sql: string) => ({
    all: (params: any[] = []) => storage.all(sql, params),
    get: (params: any[] = []) => storage.get(sql, params),
    run: (params: any[] = []) => storage.run(sql, params),
  }) };
}

function serializeValue(val: any): any {
  if (val === undefined || val === null) return null;
  if (typeof val === "object") return JSON.stringify(val);
  return val;
}

function deserializeRow(row: any): any {
  if (!row) return row;
  const out = { ...row };
  for (const [k, v] of Object.entries(out)) {
    if (typeof v === "string") {
      if ((v.startsWith("{") && v.endsWith("}")) || (v.startsWith("[") && v.endsWith("]"))) {
        try {
          out[k] = JSON.parse(v);
        } catch {
          // ignore
        }
      }
    }
  }
  return out;
}

export class SQLiteQueryBuilder<T extends TableName> {
  private scope?: { userId: string; role: string };
  private tableName: T;
  private method: "select" | "insert" | "update" | "delete" = "select";
  private selectColumns: string[] = ["*"];
  private insertData: any = null;
  private updateData: any = null;
  private isUpsert: boolean = false;
  private upsertOnConflict: string = "id";
  private conditions: { col: string; val: any; op: "=" | "!=" | "in" | "like" }[] = [];
  private orFilter: string | null = null;
  private orderCol: string | null = null;
  private orderAsc: boolean = true;
  private limitCount: number | null = null;
  private isSingle: boolean = false;
  private isMaybeSingle: boolean = false;
  private countOption: string | null = null;
  private isHead: boolean = false;

  constructor(tableName: T, scope?: { userId: string; role: string }, private strict = false) {
    this.tableName = tableName;
    this.scope = scope;
  }

  select(
    columns: string = "*",
    options?: { count?: "exact" | "planned" | "estimated"; head?: boolean },
  ) {
    if (this.method === "select") {
      this.method = "select";
    }
    this.selectColumns = columns.split(",").map((c) => c.trim());
    if (options?.count) this.countOption = options.count;
    if (options?.head) this.isHead = options.head;
    return this;
  }

  insert(data: Insert<T> | Insert<T>[]) {
    this.method = "insert";
    this.insertData = data;
    this.isUpsert = false;
    return this;
  }

  update(data: Update<T>) {
    this.method = "update";
    this.updateData = data;
    return this;
  }

  delete() {
    this.method = "delete";
    return this;
  }

  upsert(data: Insert<T> | Insert<T>[], opts?: { onConflict?: keyof Row<T> }) {
    this.method = "insert";
    this.insertData = data;
    this.isUpsert = true;
    this.upsertOnConflict = (opts?.onConflict as string) || "id";
    return this;
  }

  eq(col: keyof Row<T>, val: any) {
    this.conditions.push({ col: col as string, val, op: "=" });
    return this;
  }

  neq(col: keyof Row<T>, val: any) {
    this.conditions.push({ col: col as string, val, op: "!=" });
    return this;
  }

  like(col: keyof Row<T>, val: any) {
    this.conditions.push({ col: col as string, val, op: "like" });
    return this;
  }

  in(col: keyof Row<T>, vals: any[]) {
    this.conditions.push({ col: col as string, val: vals, op: "in" });
    return this;
  }

  or(filterStr: string) {
    this.orFilter = filterStr;
    return this;
  }

  order(col: keyof Row<T>, opts?: { ascending?: boolean }) {
    this.orderCol = col as string;
    this.orderAsc = opts?.ascending ?? true;
    return this;
  }

  limit(count: number) {
    this.limitCount = count;
    return this;
  }

  single() {
    this.isSingle = true;
    return this;
  }

  maybeSingle() {
    this.isMaybeSingle = true;
    return this;
  }

  async then<
    TResult1 = {
      data: (Row<T>[] & Row<T> & any) | null;
      count: number | null;
      error: { message: string } | null;
    },
    TResult2 = never,
  >(
    onfulfilled?:
      | ((value: {
          data: (Row<T>[] & Row<T> & any) | null;
          count: number | null;
          error: { message: string } | null;
        }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    try {
      if (typeof window !== "undefined") {
        throw new Error("Database queries must run on the server");
      }

      const activeDb = await getDb();
      if (!activeDb) {
        throw new Error("Database initialization failed");
      }
      if (this.method !== 'select' && !storage.inTransaction()) {
        const result = await storage.transaction(async () => {
          const result = await this.then();
          if (result.error) throw new Error(result.error.message);
          return result;
        });
        return onfulfilled ? onfulfilled(result) : result as any;
      }
      if (this.scope && this.method !== 'select') {
        const actor = await activeDb.prepare('SELECT role,disabled FROM accounts WHERE id=?').get([this.scope.userId]);
        if (!actor || actor.disabled || actor.role !== this.scope.role) throw new Error('Account access changed. Sign in again.');
      }
      const identifiers = [
        String(this.tableName),
        this.upsertOnConflict,
        ...this.selectColumns.filter((column) => column !== "*"),
        ...this.conditions.map((condition) => condition.col),
        ...(this.orderCol ? [this.orderCol] : []),
        ...(this.orFilter ? this.orFilter.split(",").map((part) => part.split(".")[0]) : []),
        ...Object.keys(this.updateData || {}),
        ...(this.insertData
          ? (Array.isArray(this.insertData) ? this.insertData : [this.insertData]).flatMap(
              Object.keys,
            )
          : []),
      ];
      if (identifiers.some((name) => !/^[a-z_][a-z0-9_]*$/i.test(name)))
        throw new Error("Invalid SQL identifier");
      if (this.limitCount !== null && (!Number.isInteger(this.limitCount) || this.limitCount < 0))
        throw new Error("Invalid query limit");

      if (this.scope && this.scope.role !== "project_manager") {
        const { userId, role } = this.scope;
        const table = String(this.tableName);
        const readOnly = role === "client";
        const writes: Record<string, string[]> = {
          business_analyst: [
            "requirements",
            "requirement_dependencies",
            "user_stories",
            "acceptance_criteria",
            "non_functional_requirements",
            "documents",
            "document_sections",
            "document_versions",
            "document_comments",
            "artifacts",
            "ai_analyses",
            "activity_log",
          ],
          developer: [
            "documents",
            "document_sections",
            "document_versions",
            "document_comments",
            "artifacts",
            "ai_analyses",
            "activity_log",
          ],
          qa_engineer: ["artifacts", "ai_analyses", "activity_log"],
          designer: [
            "documents",
            "document_sections",
            "document_versions",
            "document_comments",
            "artifacts",
            "ai_analyses",
            "activity_log",
          ],
        };
        if (this.method !== "select" && (readOnly || !writes[role]?.includes(table)))
          throw new Error("Forbidden: role cannot modify this record type");
        const projects = await activeDb
          .prepare(
            "SELECT id FROM projects WHERE owner_id = ? OR id IN (SELECT project_id FROM project_members WHERE user_id = ?)",
          )
          .all([userId, userId]);
        const ids = projects.map((p: any) => p.id);
        let column = "project_id";
        let allowed = ids;
        if (table === "projects") column = "id";
        else if (table === "profiles") {
          column = "id";
          allowed = [userId];
        } else if (table === "user_roles") {
          column = "user_id";
          allowed = [userId];
        } else if (table === "document_templates") {
          if (this.method !== "select") throw new Error("Forbidden");
          column = "is_global";
          allowed = [1];
        } else if (table.startsWith("document_")) {
          const docs = await activeDb
            .prepare(
              `SELECT id FROM documents WHERE project_id IN (${ids.map(() => "?").join(",")})`,
            )
            .all(ids);
          column = "document_id";
          allowed = docs.map((d: any) => d.id);
        }
        if (this.method === "insert") {
          for (const item of Array.isArray(this.insertData) ? this.insertData : [this.insertData]) {
            if (!allowed.includes(item[column]))
              throw new Error("Forbidden: project membership required");
            if (this.isUpsert) {
              const existing = await activeDb
                .prepare(`SELECT ${column} FROM ${table} WHERE ${this.upsertOnConflict} = ?`)
                .get([item[this.upsertOnConflict]]);
              if (existing && !allowed.includes(existing[column]))
                throw new Error("Forbidden: record belongs to another project");
            }
          }
        } else {
          if (
            this.method === "update" &&
            this.updateData[column] !== undefined &&
            !allowed.includes(this.updateData[column])
          )
            throw new Error("Forbidden: cannot move record to another project");
          this.conditions.push({ col: column, val: allowed, op: "in" });
        }
      }

      let data: any = null;
      let count: number | null = null;

      // Check if we need to run a count query
      if (this.countOption) {
        let countSql = `SELECT COUNT(*) as count FROM ${this.tableName}`;
        const countParams: any[] = [];
        if (this.conditions.length > 0) {
          countSql +=
            " WHERE " +
            this.conditions
              .map((c) => {
                if (c.op === "in") {
                  const placeholders = c.val.map(() => "?").join(", ");
                  countParams.push(...c.val);
                  return `${c.col} IN (${placeholders})`;
                }
                countParams.push(c.val);
                return `${c.col} ${c.op} ?`;
              })
              .join(" AND ");
        }
        const countRow = await activeDb.prepare(countSql).get(countParams);
        count = countRow ? countRow.count : 0;
      }

      if (this.isHead) {
        data = null;
      } else if (this.method === "select") {
        let selectCols = "*";
        if (this.selectColumns && this.selectColumns.length > 0 && this.selectColumns[0] !== "*") {
          selectCols = this.selectColumns.join(", ");
        }
        let sql = `SELECT ${selectCols} FROM ${this.tableName}`;
        const params: any[] = [];

        if (this.conditions.length > 0) {
          sql +=
            " WHERE " +
            this.conditions
              .map((c) => {
                if (c.op === "in") {
                  const placeholders = c.val.map(() => "?").join(", ");
                  params.push(...c.val);
                  return `${c.col} IN (${placeholders})`;
                }
                params.push(c.val);
                return `${c.col} ${c.op} ?`;
              })
              .join(" AND ");
        }

        if (this.orFilter) {
          const parts = this.orFilter.split(",");
          const orConditions = parts
            .map((part) => {
              const [col, op, val] = part.split(".");
              if (op === "eq") {
                let parsedVal: any = val;
                if (val === "true") parsedVal = 1;
                if (val === "false") parsedVal = 0;
                if (val === "null") return `${col} IS NULL`;
                params.push(parsedVal);
                return `${col} = ?`;
              }
              return "";
            })
            .filter(Boolean);

          if (orConditions.length > 0) {
            if (this.conditions.length > 0) {
              sql += ` AND (${orConditions.join(" OR ")})`;
            } else {
              sql += ` WHERE (${orConditions.join(" OR ")})`;
            }
          }
        }

        if (this.orderCol) {
          sql += ` ORDER BY ${this.orderCol} ${this.orderAsc ? "ASC" : "DESC"}`;
        }
        if (this.limitCount !== null) {
          sql += ` LIMIT ${this.limitCount}`;
        }

        const rawRows = await activeDb.prepare(sql).all(params);
        const rows = rawRows.map(deserializeRow);
        if (this.isSingle || this.isMaybeSingle) {
          data = rows[0] || null;
        } else {
          data = rows;
        }
      } else if (this.method === "insert") {
        const items = Array.isArray(this.insertData) ? this.insertData : [this.insertData];
        const results: any[] = [];

        for (const item of items) {
          if (this.isUpsert) {
            const conflictCol = this.upsertOnConflict || "id";
            const conflictVal = item[conflictCol];
            let exists = false;
            if (conflictVal !== undefined && conflictVal !== null) {
              const row = await activeDb
                .prepare(`SELECT 1 FROM ${this.tableName} WHERE ${conflictCol} = ?`)
                .get([conflictVal]);
              exists = !!row;
            }

            if (exists) {
              const keys = Object.keys(item).filter((k) => k !== conflictCol);
              const sets = keys.map((k) => `${k} = ?`).join(", ");
              const params = keys.map((k) => serializeValue(item[k]));
              params.push(conflictVal);
              const sql = `UPDATE ${this.tableName} SET ${sets} WHERE ${conflictCol} = ?`;
              await activeDb.prepare(sql).run(params);
              results.push(deserializeRow(item));
            } else {
              const keys = Object.keys(item);
              if (!item.id && keys.indexOf("id") === -1) {
                item.id = crypto.randomUUID();
                keys.push("id");
              }
              const placeholders = keys.map(() => "?").join(", ");
              const params = keys.map((k) => serializeValue(item[k]));
              const sql = `INSERT INTO ${this.tableName} (${keys.join(", ")}) VALUES (${placeholders})`;
              await activeDb.prepare(sql).run(params);
              results.push(deserializeRow(item));
            }
          } else {
            const keys = Object.keys(item);
            if (!item.id && keys.indexOf("id") === -1) {
              item.id = crypto.randomUUID();
              keys.push("id");
            }
            const placeholders = keys.map(() => "?").join(", ");
            const params = keys.map((k) => serializeValue(item[k]));
            const sql = `INSERT INTO ${this.tableName} (${keys.join(", ")}) VALUES (${placeholders})`;
            await activeDb.prepare(sql).run(params);
            results.push(deserializeRow(item));
          }
        }

        if (this.isSingle) {
          data = results[0] || null;
        } else {
          data = results;
        }
      } else if (this.method === "update") {
        const keys = Object.keys(this.updateData);
        const sets = keys.map((k) => `${k} = ?`).join(", ");
        const params = keys.map((k) => serializeValue(this.updateData[k]));

        let sql = `UPDATE ${this.tableName} SET ${sets}`;
        if (this.conditions.length > 0) {
          sql +=
            " WHERE " +
            this.conditions
              .map((c) => {
                if (c.op === "in") {
                  const placeholders = c.val.map(() => "?").join(", ");
                  params.push(...c.val);
                  return `${c.col} IN (${placeholders})`;
                }
                params.push(c.val);
                return `${c.col} ${c.op} ?`;
              })
              .join(" AND ");
        }
        await activeDb.prepare(sql).run(params);

        let selectSql = `SELECT * FROM ${this.tableName}`;
        const selectParams: any[] = [];
        if (this.conditions.length > 0) {
          selectSql +=
            " WHERE " +
            this.conditions
              .map((c) => {
                if (c.op === "in") {
                  const placeholders = c.val.map(() => "?").join(", ");
                  selectParams.push(...c.val);
                  return `${c.col} IN (${placeholders})`;
                }
                selectParams.push(c.val);
                return `${c.col} ${c.op} ?`;
              })
              .join(" AND ");
        }
        const rawRows = await activeDb.prepare(selectSql).all(selectParams);
        const rows = rawRows.map(deserializeRow);
        if (this.isSingle || this.isMaybeSingle) {
          data = rows[0] || null;
        } else {
          data = rows;
        }
      } else if (this.method === "delete") {
        let sql = `DELETE FROM ${this.tableName}`;
        const params: any[] = [];
        if (this.conditions.length > 0) {
          sql +=
            " WHERE " +
            this.conditions
              .map((c) => {
                if (c.op === "in") {
                  const placeholders = c.val.map(() => "?").join(", ");
                  params.push(...c.val);
                  return `${c.col} IN (${placeholders})`;
                }
                params.push(c.val);
                return `${c.col} ${c.op} ?`;
              })
              .join(" AND ");
        }
        await activeDb.prepare(sql).run(params);
        data = null;
      }

      const res = { data, count, error: null };
      if (onfulfilled) return onfulfilled(res);
      return res as any;
    } catch (e: any) {
      if (this.strict) {
        if (onrejected) return onrejected(e);
        throw e;
      }
      console.error("[Local DB SQL error]", e.message);
      const res = { data: null, count: null, error: { message: e.message } };
      if (onfulfilled) return onfulfilled(res);
      return res as any;
    }
  }
}

type ScopedDatabase = {
  from: <T extends TableName>(table: T) => SQLiteQueryBuilder<T>;
  transaction: <T>(work: (db: ScopedDatabase) => Promise<T>) => Promise<T>;
};
function scopedDatabase(userId: string, role: string, strict = false): ScopedDatabase {
  return {
    from: <T extends TableName>(tableName: T) => new SQLiteQueryBuilder<T>(tableName, { userId, role }, strict),
    transaction: async <T>(work: (db: ScopedDatabase) => Promise<T>): Promise<T> => {
      await getDb();
      return storage.transaction(() => work(scopedDatabase(userId, role, true)));
    },
  };
}
export const db = { forUser: scopedDatabase };
