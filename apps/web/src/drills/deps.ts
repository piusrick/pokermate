/** Randomness, clock and ids for drills; tests replace them with fixed ones. */
export const drillDeps = {
  rng: (): number => Math.random(),
  now: (): Date => new Date(),
  id: (): string => crypto.randomUUID(),
};

export function setDrillDeps(next: Partial<typeof drillDeps>): void {
  Object.assign(drillDeps, next);
}
