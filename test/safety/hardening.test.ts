import { homedir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { SpotifyHttp } from "../../src/client/http.js";
import { csvField, parseCsv, toCsv } from "../../src/library/csv.js";
import { readZipEntries } from "../../src/history/zip.js";
import { confinedExportDir } from "../../src/tools/library.js";

describe("CSV formula guard", () => {
  it("neutralises values a spreadsheet would run, and round-trips them exactly", () => {
    for (const v of ["=HYPERLINK(\"http://x\")", "+1", "-ism", "@SUM(A1)"]) expect(csvField(v).replace(/^"/, "")).toMatch(/^'/);
    expect(csvField("Plain Song")).toBe("Plain Song");
    const rows = [{ track: "=cmd|' /C calc'!A0", artist: "-Minus", album: "Normal" }];
    expect(parseCsv(toCsv(["track", "artist", "album"], rows)).rows).toEqual(rows);
  });
});

describe("export folder confinement", () => {
  const saved = process.env.SPOTIFY_EXPORT_DIR;
  afterEach(() => { if (saved === undefined) delete process.env.SPOTIFY_EXPORT_DIR; else process.env.SPOTIFY_EXPORT_DIR = saved; });

  it("keeps an agent-supplied out_dir inside the export base", () => {
    process.env.SPOTIFY_EXPORT_DIR = join(homedir(), "ghs-test-exports");
    expect(confinedExportDir("my-export")).toBe(join(homedir(), "ghs-test-exports", "my-export"));
    expect(() => confinedExportDir("../escape")).toThrow(/inside/);
    expect(() => confinedExportDir(join(homedir(), "Desktop"))).toThrow(/inside/);
    expect(() => confinedExportDir(join(homedir(), "ghs-test-exports"))).toThrow(/inside/);
  });
});

describe("bearer token scope", () => {
  it("never sends the token to a host other than Spotify's API", async () => {
    const seen: string[] = [];
    const http = new SpotifyHttp(
      { getOrCreateAccessToken: async () => ({ access_token: "tok" }) },
      { fetchImpl: (async (u: string) => { seen.push(u); return new Response("{}", { status: 200 }); }) as unknown as typeof fetch },
    );
    await expect(http.get("https://evil.example/v1/me")).rejects.toThrow(/refusing/);
    await expect(http.get("http://api.spotify.com/v1/me")).rejects.toThrow(/refusing/);
    await expect(http.get("https://api.spotify.com.evil.example/v1/me")).rejects.toThrow(/refusing/);
    await http.get("https://api.spotify.com/v1/me/playlists?offset=50");
    await http.get("/me");
    expect(seen).toEqual(["https://api.spotify.com/v1/me/playlists?offset=50", "https://api.spotify.com/v1/me"]);
  });
});

/** One deflated entry whose real size is `size` bytes (claimedSize goes in the central directory). */
function zipOf(name: string, size: number, claimedSize = size): Buffer {
  const data = deflateRawSync(Buffer.alloc(size, 0x20));
  const n = Buffer.from(name);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(data.length, 18); local.writeUInt32LE(claimedSize, 22); local.writeUInt16LE(n.length, 26);
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(8, 10);
  cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(claimedSize, 24); cd.writeUInt16LE(n.length, 28); cd.writeUInt32LE(0, 42);
  const cdOff = 30 + n.length + data.length;
  const eocd = Buffer.alloc(22); eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(46 + n.length, 12); eocd.writeUInt32LE(cdOff, 16);
  return Buffer.concat([local, n, data, cd, n, eocd]);
}

describe("zip bomb guard", () => {
  it("reads a normal entry", () => {
    expect(readZipEntries(zipOf("a.json", 1000), () => true)[0].data.length).toBe(1000);
  });
  it("refuses an entry that inflates past the cap, even when it lies about its size", () => {
    expect(() => readZipEntries(zipOf("bomb.json", 300 * 2 ** 20, 10), () => true)).toThrow(/within|too large/);
  });
});
