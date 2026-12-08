/**
 * favicon.svg is the GlassRank mark as a standalone icon, exported for apps
 * (`@glassrank/design/favicon.svg`). The playground serves its own copy from
 * public/, which must stay identical.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");

it("the playground's favicon matches the design package's", () => {
  const design = readFileSync(join(root, "packages/design/favicon.svg"), "utf8");
  const playground = readFileSync(join(root, "apps/playground/public/favicon.svg"), "utf8");
  expect(playground).toBe(design);
});
