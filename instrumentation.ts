/** Runs once when the server starts: suggestions and withdrawals that GitHub did not take at once are sent again. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { syncGitHub } = await import('./lib/github');
    const seconds = Number(process.env.GITHUB_SYNC_SECONDS) || 300;
    setInterval(() => void syncGitHub(), seconds * 1000).unref();
  }
}
