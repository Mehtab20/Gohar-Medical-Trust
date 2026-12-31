/**
 * Medical record number: `GMT-YYYY-XXXXX`, five digits. It matches the old
 * Convex format, so a printed card stays valid after the migration.
 */
export function buildMrn(year: number, random: number): string {
  return `GMT-${year}-${String(random).padStart(5, "0")}`;
}

/**
 * Builds one MRN. The caller retries on a unique clash, because 90,000 values
 * per year can collide in a large hospital.
 */
export function generateMrn(
  now: Date = new Date(),
  randomInt: () => number = () => Math.floor(10000 + Math.random() * 90000),
): string {
  return buildMrn(now.getFullYear(), randomInt());
}

/** Date-only string for a database `date` column. */
export function toDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}
