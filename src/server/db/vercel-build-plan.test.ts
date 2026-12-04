import { describe, expect, it } from "vitest";

import { planVercelBuild } from "./vercel-build-plan.ts";

const direct =
  "postgresql://user:pass@ep-cool-name-123.eu-central-1.aws.neon.tech/job_digger?sslmode=verify-full";
const pooled =
  "postgresql://user:pass@ep-cool-name-123-pooler.eu-central-1.aws.neon.tech/job_digger?sslmode=verify-full";

describe("planVercelBuild", () => {
  it("migrates a production build over the direct connection", () => {
    expect(
      planVercelBuild({
        VERCEL_ENV: "production",
        MIGRATION_DATABASE_URL: direct,
      }),
    ).toEqual({ migrationUrl: direct });
  });

  it("does not migrate preview builds or a build outside Vercel", () => {
    expect(
      planVercelBuild({
        VERCEL_ENV: "preview",
        MIGRATION_DATABASE_URL: direct,
      }),
    ).toEqual({ migrationUrl: null });
    expect(planVercelBuild({})).toEqual({ migrationUrl: null });
  });

  it("stops a production build without the migration connection", () => {
    expect(() => planVercelBuild({ VERCEL_ENV: "production" })).toThrow(
      /MIGRATION_DATABASE_URL/,
    );
    expect(() =>
      planVercelBuild({
        VERCEL_ENV: "production",
        MIGRATION_DATABASE_URL: " ",
      }),
    ).toThrow(/MIGRATION_DATABASE_URL/);
  });

  it("refuses the pooled connection and an invalid address", () => {
    expect(() =>
      planVercelBuild({
        VERCEL_ENV: "production",
        MIGRATION_DATABASE_URL: pooled,
      }),
    ).toThrow(/pooled/);
    expect(() =>
      planVercelBuild({
        VERCEL_ENV: "production",
        MIGRATION_DATABASE_URL: "not a url",
      }),
    ).toThrow(/MIGRATION_DATABASE_URL/);
  });

  it("never puts the connection string into the error", () => {
    expect(() =>
      planVercelBuild({
        VERCEL_ENV: "production",
        MIGRATION_DATABASE_URL: pooled,
      }),
    ).not.toThrow(/pass/);
  });
});
