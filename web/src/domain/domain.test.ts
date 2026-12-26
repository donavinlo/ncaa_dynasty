import { describe, expect, it } from "vitest";
import {
  ARCHETYPES, MATCHUPS, POSITION_ATTRIBUTES, POSITION_GROUPS, POSITIONS, RATING_HELP, archetypeLabel,
  archetypesFor, findArchetype, formatMmss, matchupNotes, nextClassYear, parseMmss, passerRating, rankBucket,
  ratingFormAttributes,
} from ".";
import type { ClassYear } from ".";

describe("nextClassYear", () => {
  it.each<[ClassYear, boolean, ClassYear | null]>([
    ["FR", false, "SO"], ["SO", false, "JR"], ["JR", false, "SR"], ["SR", false, null],
    ["FR", true, "RS FR"], ["RS FR", false, "RS SO"], ["RS JR", false, "RS SR"], ["RS SR", false, null],
    ["RS SO", true, "RS JR"], // can't redshirt twice; just advances
  ])("%s redshirting=%s -> %s", (cur, rs, expected) => {
    expect(nextClassYear(cur, rs)).toBe(expected);
  });
});

describe("football helpers", () => {
  it("passer rating", () => {
    expect(passerRating(20, 30, 250, 2, 1)).toBe(152);
    expect(passerRating(0, 0, 0, 0, 0)).toBeNull();
  });
  it("MM:SS", () => {
    expect(parseMmss("31:24")).toBe(1884);
    expect(parseMmss("")).toBeNull();
    expect(() => parseMmss("31:75")).toThrow();
    expect(() => parseMmss("ab:cd")).toThrow();
    expect(formatMmss(parseMmss("28:09"))).toBe("28:09");
  });
  it("rank buckets", () => {
    expect([1, 25, 26, 100, 130, null].map(rankBucket)).toEqual(["1-25", "1-25", "26-50", "51-100", "101+", "Unknown"]);
  });
});

describe("archetypes", () => {
  it("every position has archetypes and a ratings list", () => {
    for (const pos of POSITIONS) {
      expect(archetypesFor(pos).length, pos).toBeGreaterThan(0);
      expect(POSITION_ATTRIBUTES[POSITION_GROUPS[pos]], pos).toBeDefined();
    }
  });

  it("archetype drivers are on the position's ratings list", () => {
    for (const pos of POSITIONS) {
      const ratings = POSITION_ATTRIBUTES[POSITION_GROUPS[pos]];
      for (const a of archetypesFor(pos)) {
        expect(a.builtOn.filter((r) => !ratings.includes(r)), `${pos} ${a.name}`).toEqual([]);
      }
    }
  });

  it("rating help names real ratings", () => {
    const every = new Set(Object.values(POSITION_ATTRIBUTES).flat());
    expect(Object.keys(RATING_HELP).filter((r) => !every.has(r))).toEqual([]);
  });

  it("matchups reference real archetypes", () => {
    const ok = ([family, name]: [string, string]) =>
      ARCHETYPES[family as keyof typeof ARCHETYPES].some((a) => a.name === name);
    for (const m of MATCHUPS) {
      expect(ok([m.family, m.archetype]), m.archetype).toBe(true);
      for (const ref of [...m.attack, ...m.careful]) expect(ok(ref), `${m.archetype} -> ${ref}`).toBe(true);
    }
  });

  it("DL splits into ends and tackles", () => {
    expect(findArchetype("LEDG", "Edge Setter")).not.toBeNull();
    expect(findArchetype("DT", "Edge Setter")).toBeNull();
    expect(archetypeLabel("REDG", "Speed Rusher")).toBe("EDGE · Speed Rusher");
    expect(archetypeLabel("DT", "Speed Rusher")).toBe("DT · Speed Rusher");
  });

  it("ratings form puts drivers first and keeps saved ratings", () => {
    const attrs = ratingFormAttributes("CB", "Bump and Run", ["Overall", "Agility"]);
    const names = attrs.map((a) => a.rating);
    expect(names.slice(0, 5)).toEqual(["Overall", "Acceleration", "Speed", "Man Coverage", "Press"]);
    expect(attrs.filter((a) => a.star).map((a) => a.rating)).toEqual(["Acceleration", "Speed", "Man Coverage", "Press"]);
    expect(names.at(-1)).toBe("Agility");
    expect(new Set(names).size).toBe(names.length);
    expect(ratingFormAttributes("CB", null).map((a) => a.rating)).toEqual(POSITION_ATTRIBUTES.CB);
  });

  it("matchup notes work in both directions", () => {
    const [note] = matchupNotes("WR", "Speedster");
    expect(note.counters).toEqual([["CB", "Bump and Run"]]);
    expect(note.beatenByHim).toEqual([["CB", "Zone"]]);
    const notes = matchupNotes("CB", "Bump and Run");
    const beatHim = notes.flatMap((n) => n.counters.map((r) => r.join(":")));
    const heBeats = notes.flatMap((n) => n.beatenByHim.map((r) => r.join(":")));
    expect(beatHim).toContain("WR:Route Artist");
    expect(heBeats).toContain("WR:Speedster");
    expect(matchupNotes("WR", null)).toEqual([]);
  });
});
