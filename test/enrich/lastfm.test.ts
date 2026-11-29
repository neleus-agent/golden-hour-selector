import { applyPopularity, cleanTitle, emptyPopCache, lastfmMyPlays, lastfmTracks, lfKey } from "../../src/enrich/popularity.js";

describe("cleanTitle", () => {
  it("drops Spotify edition noise, keeps the song", () => {
    expect(cleanTitle("Paper Lanterns - Studio Edition / Remastered 2009")).toBe("Paper Lanterns");
    expect(cleanTitle("Copper Moon - Remastered 2007")).toBe("Copper Moon");
    expect(cleanTitle("Slow River (Remastered 2015)")).toBe("Slow River");
    expect(cleanTitle("Late Train - Single Version")).toBe("Late Train");
    expect(cleanTitle("Glass Hours")).toBe("Glass Hours");
    expect(cleanTitle("Live and Let Die - Live")).toBe("Live and Let Die - Live"); // a live take is a different recording
  });
});

describe("Last.fm", () => {
  const rows = [
    { track: "Glass Hours", artists: "The Fictionals", track_uri: "spotify:track:a" },
    { track: "Glass Hours - Remastered", artists: "The Fictionals", track_uri: "spotify:track:b" }, // same lookup key
    { track: "Nope", artists: "Nobody", track_uri: "spotify:track:c" },
  ];

  it("looks each song up once, retries on rate limit, caches misses", async () => {
    const urls: string[] = [];
    const replies = [{ error: 29 }, { track: { listeners: "1234567", playcount: "23456789" } }, { error: 6, message: "Track not found" }];
    const cache = emptyPopCache();
    await lastfmTracks(rows, cache, {
      userAgent: "t", apiKey: "k", sleep: async () => {},
      fetchImpl: (async (u: string) => { urls.push(u); return new Response(JSON.stringify(replies.shift())); }) as unknown as typeof fetch,
    });
    expect(urls.length).toBe(3); // 2 songs + 1 retry
    expect(cache.lf[lfKey("The Fictionals", "Glass Hours")]).toEqual({ listeners: 1234567, plays: 23456789 });
    expect(cache.lf[lfKey("Nobody", "Nope")]).toBeNull();
  });

  it("stops on a rejected key instead of silently caching nulls", async () => {
    await expect(lastfmTracks(rows, emptyPopCache(), {
      userAgent: "t", apiKey: "bad", sleep: async () => {},
      fetchImpl: (async () => new Response(JSON.stringify({ error: 10, message: "Invalid API key" }))) as unknown as typeof fetch,
    })).rejects.toThrow(/rejected the API key/);
  });

  it("reads my plays across pages and puts them in my_plays", async () => {
    const pages = [
      { toptracks: { track: [{ name: "Glass Hours", playcount: "12", artist: { name: "The Fictionals" } }], "@attr": { totalPages: "2" } } },
      { toptracks: { track: [{ name: "Low Tide", playcount: "3", artist: { name: "Harbour Lights" } }], "@attr": { totalPages: "2" } } },
    ];
    const mine = await lastfmMyPlays({ userAgent: "t", apiKey: "k", user: "u", fetchImpl: (async () => new Response(JSON.stringify(pages.shift()))) as unknown as typeof fetch });
    expect(mine.size).toBe(2);
    const out = applyPopularity(rows, emptyPopCache(), mine);
    expect(out.map((r) => r.my_plays)).toEqual(["12", "12", "0"]);
  });
});
