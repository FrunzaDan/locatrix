// The e2e projects' shared rules: read by playwright.config.ts (which spec runs in which project) and affected.mjs
// (which project an affected spec runs in). One definition, so the two cannot drift.

/**
 * Specs that assert on response times (ms after a click or key). They run in their own project, "timing", one at a
 * time: `./build-test.sh` runs them after the rest, so the other workers' load does not decide the result.
 */
export const TIMING = /(gods-eye-response|indicator-picker|analytics-gallery)\.spec\.ts$/;
