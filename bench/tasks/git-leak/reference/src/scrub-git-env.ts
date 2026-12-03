// Test preload: drop git's hook variables so node child_process calls in tests cannot reach the real repo.
for (const k of Object.keys(process.env)) if (k.startsWith("GIT_")) delete process.env[k];
