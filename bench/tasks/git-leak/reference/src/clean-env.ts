/** process.env without git's repository-locating variables (GIT_DIR, GIT_INDEX_FILE, GIT_WORK_TREE, …). */
export function cleanEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !k.startsWith("GIT_")) out[k] = v;
  return out;
}
