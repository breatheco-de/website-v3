import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { inspectCaxtonLayout } from "./layout";

describe("inspectCaxtonLayout", () => {
  let home: string;
  const prevMarketplace = process.env.CAXTON_MARKETPLACE;

  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "caxton-layout-"));
    process.env.CAXTON_MARKETPLACE = "1";
  });

  afterEach(() => {
    fs.rmSync(home, { recursive: true, force: true });
    if (prevMarketplace === undefined) delete process.env.CAXTON_MARKETPLACE;
    else process.env.CAXTON_MARKETPLACE = prevMarketplace;
  });

  it("marks flat marketplace installs as unsupported", () => {
    fs.writeFileSync(path.join(home, "CAXTON_VERSION"), "1.0.0\n");
    const info = inspectCaxtonLayout(home);
    expect(info.marketplace).toBe(true);
    expect(info.layoutSupported).toBe(false);
    expect(info.runningVersion).toBe("1.0.0");
  });

  it("supports current → releases/<ver> symlink layout", () => {
    const release = path.join(home, "releases", "1.2.3");
    fs.mkdirSync(release, { recursive: true });
    fs.writeFileSync(path.join(release, "CAXTON_VERSION"), "1.2.3\n");
    fs.symlinkSync("releases/1.2.3", path.join(home, "current"));
    fs.mkdirSync(path.join(home, "releases", "1.1.0"), { recursive: true });

    const info = inspectCaxtonLayout(home);
    expect(info.layoutSupported).toBe(true);
    expect(info.runningVersion).toBe("1.2.3");
    expect(info.releaseDirs).toEqual(["1.1.0", "1.2.3"]);
    expect(info.previousVersion).toBe("1.1.0");
  });
});
