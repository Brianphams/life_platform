import { randomUUID } from "node:crypto";
import { BadRequestException } from "@nestjs/common";
import {
  createPool,
  type Pool,
  type PoolConnection,
  type RowDataPacket,
} from "mysql2/promise";
import schemaData from "./schema.json" with { type: "json" };
import { databaseTls } from "../db-tls.js";

export type Row = Record<string, any>;
type Field = {
  column: string;
  type: string;
  nullable: boolean;
  default: string | null;
  values: string[] | null;
};
const schema = schemaData as Record<
  string,
  { fields: Record<string, Field>; primary: string[] }
>;
function parameters(
  values: unknown[],
): (string | number | boolean | Date | Buffer | null)[] {
  return values.map((value) => {
    if (
      value === null ||
      typeof value === "string" ||
      typeof value === "boolean" ||
      (typeof value === "number" && Number.isFinite(value)) ||
      value instanceof Date ||
      Buffer.isBuffer(value)
    )
      return value;
    throw new Error("Unsupported SQL parameter");
  });
}
export interface Sql {
  all(sql: string, args?: unknown[]): Promise<Row[]>;
  one(sql: string, args?: unknown[]): Promise<Row | null>;
  run(sql: string, args?: unknown[]): Promise<void>;
  transaction<T>(operation: (db: Database) => Promise<T>): Promise<T>;
}

/** Internal repository only: table/field identifiers are validated against the versioned schema. */
export class Database implements Sql {
  private pool?: Pool;
  constructor(private readonly connection?: PoolConnection) {}
  private executor() {
    if (this.connection) return this.connection;
    if (!this.pool) {
      if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL required");
      this.pool = createPool({
        uri: process.env.DATABASE_URL,
        ssl: databaseTls(),
        connectionLimit: 8,
        timezone: "Z",
        dateStrings: true,
        multipleStatements: false,
      });
    }
    return this.pool;
  }
  async all(sql: string, args: unknown[] = []): Promise<Row[]> {
    const [rows] = await this.executor().execute<RowDataPacket[]>(
      sql,
      parameters(args),
    );
    return rows;
  }
  async one(sql: string, args: unknown[] = []) {
    return (await this.all(sql, args))[0] ?? null;
  }
  async run(sql: string, args: unknown[] = []) {
    await this.executor().execute(sql, parameters(args));
  }
  async transaction<T>(operation: (db: Database) => Promise<T>): Promise<T> {
    if (this.connection)
      throw new Error("Nested transactions are not supported");
    this.executor();
    const connection = await this.pool!.getConnection();
    try {
      await connection.beginTransaction();
      const value = await operation(new Database(connection));
      await connection.commit();
      return value;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }
  async onModuleDestroy() {
    await this.close();
  }
  async close() {
    await this.pool?.end();
    this.pool = undefined;
  }
  fields(table: string) {
    if (!Object.hasOwn(schema, table)) throw new Error("Unknown table");
    return schema[table].fields;
  }
  map(table: string, row: Row): Row {
    const output: Row = {};
    for (const [name, field] of Object.entries(this.fields(table))) {
      if (!Object.hasOwn(row, field.column)) continue;
      let value = row[field.column];
      if (value != null) {
        if (field.type === "Json" && typeof value === "string")
          value = JSON.parse(value);
        if (field.type === "Boolean") value = Boolean(Number(value));
        if (["Int", "Decimal"].includes(field.type)) value = Number(value);
        if (field.type === "DateTime")
          value = new Date(
            typeof value === "string" && !value.includes("T")
              ? value.replace(" ", "T") + "Z"
              : value,
          ).toISOString();
      }
      output[name] = value;
    }
    return output;
  }
  private where(table: string, key: Row) {
    if (!Object.keys(key).length) throw new Error("A key is required");
    const fields = this.fields(table);
    return Object.keys(key)
      .map((name) => {
        if (!Object.hasOwn(fields, name)) throw new Error("Unknown key");
        return `\`${fields[name].column}\`=?`;
      })
      .join(" AND ");
  }
  async record(table: string, key: Row, lock = false) {
    const row = await this.one(
      `SELECT * FROM \`${table}\` WHERE ${this.where(table, key)}${lock ? " FOR UPDATE" : ""}`,
      Object.values(key),
    );
    return row ? this.map(table, row) : null;
  }
  async records(
    table: string,
    where = "1",
    args: unknown[] = [],
    suffix = "LIMIT 100",
  ) {
    this.fields(table);
    return (
      await this.all(
        `SELECT * FROM \`${table}\` WHERE ${where} ${suffix}`,
        args,
      )
    ).map((row) => this.map(table, row));
  }
  async write(table: string, data: Row, key?: Row) {
    const fields = this.fields(table),
      row: Row = {};
    for (const [name, input] of Object.entries(data)) {
      if (!Object.hasOwn(fields, name))
        throw new BadRequestException(`Unknown field: ${name}`);
      const field = fields[name];
      let value = input;
      if (value == null) {
        if (!field.nullable)
          throw new BadRequestException(`Required field: ${name}`);
        value = null;
      } else {
        if (field.values && !field.values.includes(value))
          throw new BadRequestException(`Invalid ${name}`);
        if (field.type === "Json") value = JSON.stringify(value);
        else if (field.type === "Boolean") {
          if (typeof value !== "boolean")
            throw new BadRequestException(`Boolean required: ${name}`);
          value = Number(value);
        } else if (["Int", "Decimal", "BigInt"].includes(field.type)) {
          if (
            typeof value !== "number" ||
            !Number.isFinite(value) ||
            (field.type !== "Decimal" && !Number.isSafeInteger(value))
          )
            throw new BadRequestException(`Number required: ${name}`);
        } else if (field.type === "DateTime") {
          if (typeof value !== "string" || !Number.isFinite(Date.parse(value)))
            throw new BadRequestException(`Date required: ${name}`);
          value = new Date(value).toISOString().slice(0, 23).replace("T", " ");
        } else if (typeof value !== "string" || value.length > 200000)
          throw new BadRequestException(`Invalid text: ${name}`);
      }
      row[field.column] = value;
    }
    for (const [name, field] of Object.entries(fields)) {
      if (Object.hasOwn(row, field.column)) continue;
      if (!key && field.default === "uuid") row[field.column] = randomUUID();
      if (field.default === "updated" || (!key && field.default === "now"))
        row[field.column] = new Date()
          .toISOString()
          .slice(0, 23)
          .replace("T", " ");
      if (!key && !field.nullable && field.default === null)
        throw new BadRequestException(`Missing field: ${name}`);
    }
    if (key) {
      if (Object.keys(row).length)
        await this.run(
          `UPDATE \`${table}\` SET ${Object.keys(row)
            .map((column) => `\`${column}\`=?`)
            .join(",")} WHERE ${this.where(table, key)}`,
          [...Object.values(row), ...Object.values(key)],
        );
    } else {
      await this.run(
        `INSERT INTO \`${table}\` (${Object.keys(row)
          .map((column) => `\`${column}\``)
          .join(",")}) VALUES (${Object.keys(row)
          .map(() => "?")
          .join(",")})`,
        Object.values(row),
      );
      key = Object.fromEntries(
        schema[table].primary.map((name) => [name, row[fields[name].column]]),
      );
    }
    return (await this.record(table, key))!;
  }
  async delete(table: string, key: Row) {
    await this.run(
      `DELETE FROM \`${table}\` WHERE ${this.where(table, key)}`,
      Object.values(key),
    );
  }
}
