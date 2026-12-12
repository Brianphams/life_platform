import type { ConnectionOptions } from "mysql2";

/** Verify hosted MySQL certificates, including providers with a private CA. */
export function databaseTls(): ConnectionOptions["ssl"] | undefined {
  if (process.env.DB_TLS !== "true") return undefined;
  const encodedCa = process.env.DB_CA_CERT_BASE64;
  return {
    minVersion: "TLSv1.2",
    ...(encodedCa ? { ca: Buffer.from(encodedCa, "base64").toString("utf8") } : {}),
  };
}
