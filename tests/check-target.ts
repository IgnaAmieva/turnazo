import { expect } from "vitest";
import { sep } from "node:path";
if (!expect.getState().testPath?.split(sep).join("/").includes("/tests/unit/")) {
  await import("./local-only");
}
