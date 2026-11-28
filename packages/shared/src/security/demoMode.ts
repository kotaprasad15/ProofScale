/** Demo fixtures are an explicit local opt-in and can never enable production credentials. */
export function isDemoModeEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.DEMO_MODE === 'true';
}
