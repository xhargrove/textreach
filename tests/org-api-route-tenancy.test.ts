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

/** Bodies inside `runApi(async () => { ... });` (brace-balanced). */
function extractRunApiHandlerBodies(source: string): string[] {
  const marker = "runApi(async () => {";
  const bodies: string[] = [];
  let searchFrom = 0;
  while (searchFrom < source.length) {
    const start = source.indexOf(marker, searchFrom);
    if (start === -1) break;
    let i = start + marker.length;
    let depth = 1;
    while (i < source.length && depth > 0) {
      const c = source[i];
      if (c === "{") depth += 1;
      else if (c === "}") depth -= 1;
      i += 1;
    }
    bodies.push(source.slice(start + marker.length, i - 1));
    searchFrom = i;
  }
  return bodies;
}

describe("org API route tenancy", () => {
  it("every organizations/*/route.ts awaits requireOrganizationMember in each runApi handler", () => {
    const routes: string[] = [];
    collectRouteFiles(orgApiRoot, routes);
    expect(routes.length).toBeGreaterThan(0);

    for (const filePath of routes) {
      const src = readFileSync(filePath, "utf8");
      const bodies = extractRunApiHandlerBodies(src);
      expect(
        bodies.length,
        `${filePath}: expected at least one runApi(async () => { ... })`,
      ).toBeGreaterThan(0);

      const requireMatches = src.match(/await\s+requireOrganizationMember\s*\(/g);
      expect(
        requireMatches?.length ?? 0,
        `${filePath}: one requireOrganizationMember per runApi handler`,
      ).toBe(bodies.length);

      for (let i = 0; i < bodies.length; i++) {
        const body = bodies[i];
        expect(
          body,
          `${filePath} handler #${i + 1} must enforce org membership via requireOrganizationMember`,
        ).toMatch(/await\s+requireOrganizationMember\s*\(/);

        const paramsIdx = body.search(/await\s+context\.params/);
        const requireIdx = body.search(/await\s+requireOrganizationMember\s*\(/);
        expect(
          paramsIdx,
          `${filePath} handler #${i + 1}: await context.params must appear before requireOrganizationMember`,
        ).toBeGreaterThanOrEqual(0);
        expect(paramsIdx, `${filePath} handler #${i + 1}`).toBeLessThan(
          requireIdx,
        );

        const adminIdx = body.search(/getSupabaseAdminClient\s*\(/);
        if (adminIdx !== -1) {
          expect(
            requireIdx,
            `${filePath} handler #${i + 1}: requireOrganizationMember before service-role Supabase client`,
          ).toBeLessThan(adminIdx);
        }
      }
    }
  });
});
