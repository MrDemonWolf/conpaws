/**
 * Humans take longer than this to read two fields and type an email.
 *
 * The server still answers `{ ok: true }` below this, so a bot learns nothing.
 * The form keeps its button disabled until the same moment, so a person does
 * not see the success screen for a signup that was never stored.
 */
export const MIN_ELAPSED_MS = 2000;
