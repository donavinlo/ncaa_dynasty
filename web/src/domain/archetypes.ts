import { ARCHETYPES, MATCHUPS, POSITION_ATTRIBUTES, POSITION_FAMILY, POSITION_GROUPS } from "./data";
import type { Archetype, ArchetypeRef, Family, Position } from "./types";

export function positionFamily(position: string | null | undefined): Family | null {
  return position ? (POSITION_FAMILY[position as Position] ?? null) : null;
}

export function archetypesFor(position: string | null | undefined): Archetype[] {
  const family = positionFamily(position);
  return family ? ARCHETYPES[family] : [];
}

export function findArchetype(position: string | null | undefined, name: string | null | undefined): Archetype | null {
  return archetypesFor(position).find((a) => a.name === name) ?? null;
}

/** "WR · Speedster". Names repeat across positions (WR and TE Physical Route Runner). */
export function archetypeLabel(position: string | null | undefined, name: string | null | undefined): string | null {
  if (!name) return null;
  const family = positionFamily(position);
  return family ? `${family} · ${name}` : name;
}

export function positionAttributes(position: string | null | undefined): string[] {
  const group = position ? POSITION_GROUPS[position as Position] : undefined;
  return group ? POSITION_ATTRIBUTES[group] : ["Overall"];
}

/** Ratings for the entry form: Overall, the archetype's drivers (star = true), the rest of the
 * position's list, then anything already saved that the list no longer has (so re-saving keeps it). */
export function ratingFormAttributes(
  position: string | null | undefined,
  archetype: string | null | undefined,
  alreadySaved: string[] = [],
): { rating: string; star: boolean }[] {
  const drivers = (findArchetype(position, archetype)?.builtOn ?? []).filter((r) => r !== "Overall");
  const ordered = ["Overall", ...drivers, ...positionAttributes(position), ...alreadySaved];
  return [...new Set(ordered)].map((rating) => ({ rating, star: drivers.includes(rating) }));
}

export interface MatchupNote {
  headline: string;
  /** Archetypes on the other side who win this matchup. */
  counters: ArchetypeRef[];
  /** Archetypes on the other side he beats. */
  beatenByHim: ArchetypeRef[];
  why: string;
}

const same = (a: ArchetypeRef, b: ArchetypeRef) => a[0] === b[0] && a[1] === b[1];

/** Every matchup row that mentions this player's archetype, seen from the other side. */
export function matchupNotes(position: string | null | undefined, archetype: string | null | undefined): MatchupNote[] {
  const family = positionFamily(position);
  if (!family || !archetype) return [];
  const me: ArchetypeRef = [family, archetype];
  const notes: MatchupNote[] = [];
  for (const m of MATCHUPS) {
    const row: ArchetypeRef = [m.family, m.archetype];
    if (same(row, me)) {
      notes.push({
        headline: `Best against: ${m.attackText}. Struggles against: ${m.carefulText}.`,
        counters: m.careful, beatenByHim: m.attack, why: m.why,
      });
    } else if (m.attack.some((r) => same(r, me))) {
      notes.push({ headline: `A ${m.family} ${m.archetype} beats him (${m.attackText}).`,
        counters: [row], beatenByHim: [], why: m.why });
    } else if (m.careful.some((r) => same(r, me))) {
      notes.push({ headline: `He gives a ${m.family} ${m.archetype} trouble (${m.carefulText}).`,
        counters: [], beatenByHim: [row], why: m.why });
    }
  }
  return notes;
}
