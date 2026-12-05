import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  CONTAINER_CA_FILE,
  isPooledNeonUrl,
  neonDirectUrl,
  neonDockerArgs,
} from "./neon.ts";

const DIRECT =
  "postgresql://author:secret@ep-cool-1234.eu-central-1.aws.neon.tech/job_digger?sslmode=verify-full&channel_binding=require";
const POOLED = DIRECT.replace("ep-cool-1234", "ep-cool-1234-pooler");

describe("isPooledNeonUrl", () => {
  it("tells the pooled host by -pooler after the endpoint id", () => {
    expect(isPooledNeonUrl(POOLED)).toBe(true);
    expect(isPooledNeonUrl(DIRECT)).toBe(false);
  });
});

describe("neonDirectUrl", () => {
  it("takes MIGRATION_DATABASE_URL and makes libpq check the certificate with the mounted bundle", () => {
    const url = new URL(neonDirectUrl({ MIGRATION_DATABASE_URL: DIRECT }));

    expect(url.hostname).toBe("ep-cool-1234.eu-central-1.aws.neon.tech");
    expect(url.pathname).toBe("/job_digger");
    expect(url.searchParams.get("sslmode")).toBe("verify-full");
    expect(url.searchParams.get("sslrootcert")).toBe(CONTAINER_CA_FILE);
    expect(url.searchParams.get("channel_binding")).toBe("require");
  });

  it("raises sslmode=require to verify-full", () => {
    const url = new URL(
      neonDirectUrl({
        MIGRATION_DATABASE_URL: DIRECT.replace("verify-full", "require"),
      }),
    );

    expect(url.searchParams.get("sslmode")).toBe("verify-full");
  });

  it("refuses a missing value", () => {
    expect(() => neonDirectUrl({})).toThrow(/MIGRATION_DATABASE_URL/);
    expect(() => neonDirectUrl({ MIGRATION_DATABASE_URL: " " })).toThrow(
      /MIGRATION_DATABASE_URL/,
    );
  });

  it("refuses the pooled string: pg_dump does not work through PgBouncer", () => {
    expect(() => neonDirectUrl({ MIGRATION_DATABASE_URL: POOLED })).toThrow(
      /pooled/,
    );
  });

  it("never echoes the connection string in an error", () => {
    expect(() =>
      neonDirectUrl({ MIGRATION_DATABASE_URL: "not a url with secret" }),
    ).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining("secret"),
      }),
    );
    expect(() => neonDirectUrl({ MIGRATION_DATABASE_URL: POOLED })).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining("secret"),
      }),
    );
  });
});

describe("neonDockerArgs", () => {
  it("runs the tool in a throwaway container with the URL from the environment, not the command line", () => {
    const args = neonDockerArgs("pg_dump", ["-Fc"]);

    expect(args.slice(0, 3)).toEqual(["run", "--rm", "-i"]);
    expect(args).toContain("NEON_URL");
    expect(args.join(" ")).not.toContain("postgresql://");
    expect(args.slice(-2)).toEqual(["pg_dump", "-Fc"]);
  });

  it("mounts the macOS certificate bundle read-only where the URL points", () => {
    const args = neonDockerArgs("pg_restore", []);

    expect(args).toContain(`/private/etc/ssl/cert.pem:${CONTAINER_CA_FILE}:ro`);
  });

  it("uses the same image as the local database, so the client matches PostgreSQL 18", () => {
    const compose = readFileSync("docker-compose.yml", "utf8");
    const image = /image:\s*(\S+)/.exec(compose)?.[1];

    expect(neonDockerArgs("pg_dump", [])).toContain(image);
  });
});
