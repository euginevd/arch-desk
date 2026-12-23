// The settings that keep an install safe: the data key, the way to the database, and what the
// server refuses to start with outside someone's own machine.
import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.ts";
import { databaseTls, tlsProblem } from "./db-tls.ts";

const REAL = {
  ENVIRONMENT: "aws",
  SESSION_KEY: "s".repeat(64),
  DATA_KEY: "k".repeat(64),
  WEB_ORIGINS: "https://desk.example.org",
  DATABASE_URL: "postgres://desk:pw@db.example.org/desk",
};

describe("a real install", () => {
  it("starts with these, and checks the database's certificate without being told to", () => {
    const config = loadConfig(REAL);
    expect(databaseTls(config)).toMatchObject({ rejectUnauthorized: true, minVersion: "TLSv1.2" });
  });

  it("won't start without its own data key", () => {
    expect(() => loadConfig({ ...REAL, DATA_KEY: "" })).toThrow(/DATA_KEY is needed/);
    expect(() => loadConfig({ ...REAL, DATA_KEY: "short" })).toThrow(/at least 32/);
    expect(() => loadConfig({ ...REAL, DATA_KEY: REAL.SESSION_KEY })).toThrow(/must differ/);
    expect(() => loadConfig({ ...REAL, DATA_KEY_OLD: "short" })).toThrow(/at least 32/);
  });

  it("won't send anything plain", () => {
    expect(() => loadConfig({ ...REAL, WEB_ORIGINS: "http://desk.example.org" })).toThrow(/https/);
    expect(() => loadConfig({ ...REAL, GITHUB_API_URL: "http://git.example.org" })).toThrow(
      /https/,
    );
    expect(() => loadConfig({ ...REAL, COOKIE_SECURE: "false" })).toThrow(/COOKIE_SECURE/);
    expect(() => loadConfig({ ...REAL, DATABASE_TLS: "same-machine" })).toThrow(/same machine/);
  });

  it("won't take an address that turns the certificate check off", () => {
    for (const extra of ["sslmode=no-verify", "sslmode=disable", "ssl=false", "host=10.0.0.1"]) {
      expect(() => loadConfig({ ...REAL, DATABASE_URL: `${REAL.DATABASE_URL}?${extra}` })).toThrow(
        /DATABASE_URL/,
      );
    }
  });
});

describe("a database beside the app", () => {
  const at = (host: string) =>
    tlsProblem({
      ENVIRONMENT: "aws",
      DATABASE_TLS: "same-machine",
      DATABASE_URL: `postgres://desk:pw@${host}/desk`,
    });
  it("can be plain, and nothing further away can", () => {
    for (const host of ["localhost", "127.0.0.1", "[::1]", "postgres"]) expect(at(host)).toBeNull();
    for (const host of ["10.0.0.4", "db.example.org", "127.0.0.1.example.org"]) {
      expect(at(host)).toMatch(/same machine/);
    }
  });
});

it("a local install starts with no data key", () => {
  const local = {
    ...REAL,
    ENVIRONMENT: "local",
    DATA_KEY: "",
    DATABASE_URL: "postgres://localhost/d",
  };
  expect(databaseTls(loadConfig(local))).toBe(false);
});
