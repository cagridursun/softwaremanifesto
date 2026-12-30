import { GitHubMark } from './GitHubMark';

type Props = {
  /** https://github.com/<owner>/<name> */
  repository: string;
  label: string;
  newTab: string;
  /** Prefills the form on GitHub, e.g. "11. Privacy". Nothing the visitor typed on this site is ever added to the address. */
  principle?: string;
};

/** Opens the public suggestion form (.github/ISSUE_TEMPLATE/suggestion.yml) in a new tab. */
export function PublicSuggestionLink({ repository, label, newTab, principle }: Props) {
  const query = new URLSearchParams({ template: 'suggestion.yml', ...(principle ? { title: `${principle}: `, principle } : {}) });
  return (
    <a className="button secondary button-with-icon" href={`${repository}/issues/new?${query}`} target="_blank" rel="noopener noreferrer">
      <GitHubMark />
      <span>
        {label}
        <span className="visually-hidden"> ({newTab})</span>
      </span>
    </a>
  );
}
