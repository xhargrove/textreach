import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const orgApiRoot = join(__dirname, "../app/api/organizations");

function collectRouteFiles(dir: string, acc: string[]): void {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      collectRouteFiles(p, acc);
    } else if (name === "route.ts") {
      acc.push(p);
    }
  }
}

describe("org API route tenancy", () => {
  it("every organizations/*/route.ts awaits requireOrganizationMember before business logic", () => {
    const routes: string[] = [];
    collectRouteFiles(orgApiRoot, routes);
    expect(routes.length).toBeGreaterThan(0);

    for (const filePath of routes) {
      const src = readFileSync(filePath, "utf8");
      expect(
        src,
        `${filePath} must enforce org membership via requireOrganizationMember`,
      ).toMatch(/await\s+requireOrganizationMember\s*\(/);
    }
  });
});
