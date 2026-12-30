import { repositoryUrl } from '@/lib/settings';
import type { Dictionary } from '@/lib/i18n';
import { GitHubMark } from './GitHubMark';

/** Link to the public repository with the GitHub mark. Opens a new tab and says so to screen readers; without a repository nothing is shown. */
export function RepositoryLink({ s }: { s: Dictionary }) {
  const repository = repositoryUrl();
  if (!repository) return null;
  return (
    <a className="repository-link" href={repository} target="_blank" rel="noopener noreferrer">
      <GitHubMark />
      <span>
        {s.site.repository}
        <span className="visually-hidden"> ({s.site.newTab})</span>
      </span>
    </a>
  );
}
