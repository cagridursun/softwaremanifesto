# Contributing

Everyone is welcome to help with the text, the translations and the code. You can write in any language; Turkish and English get the fastest answers.

**Türkçe:** Değişiklik önermek için [öneri formunu](https://github.com/cagridursun/softwaremanifesto/issues/new?template=suggestion.yml), soru ve görüş için [Discussions](https://github.com/cagridursun/softwaremanifesto/discussions) sayfasını, hata bildirmek veya değişiklik göndermek için issue ve pull request kullan. Türkçe yazabilirsin.

## Where to write

| You want to | Use |
| --- | --- |
| Suggest a new principle or a change to the text | [The suggestion form](https://github.com/cagridursun/softwaremanifesto/issues/new?template=suggestion.yml), or without an account through [the form on the site](https://softwaremanifesto.org/en/participate), which is published as an issue too |
| Ask or talk about the manifesto | [Discussions](https://github.com/cagridursun/softwaremanifesto/discussions) |
| Report a bug, a typo or a wrong translation | [Issues](https://github.com/cagridursun/softwaremanifesto/issues) |
| Send a correction or an improvement | A pull request |
| Report a security problem | Privately, see [SECURITY.md](SECURITY.md) |

Everything here is public and stays public. Do not post personal data, confidential workplace information or somebody else's details.

## The text of the manifesto

- The Turkish text (`content/manifesto/tr.md`) is the source; translations follow it.
- Changes in **meaning** (a new, removed, stronger or weaker demand) are discussed first, in an issue. The manifesto has twelve principles.
- Typos and clearer wording can go straight into a pull request. Say why the new wording is better.
- Do not touch `content/versions/`. Those are the archived copies people signed or read, and they never change. A maintainer gives the new text a version id with the editor tool.
- Translations: fix what sounds unnatural or differs from the Turkish. The current translations were made with AI and have not all been read by a native speaker, so this is very useful help. The same applies to the interface texts in `lib/i18n/`.

## Code

```bash
npm install
npm run dev
```

Before you open a pull request:

```bash
npm run typecheck
npm run build
npm run test:acceptance
```

- Code, comments, file names and commit messages are in English.
- No analytics, trackers, external fonts or third-party scripts. The site promises this to its readers.
- Anything that stores more data, or stores it longer, has to be discussed first.
- A new interface text needs all six languages. If you cannot write one of them, say so in the pull request.

## Conduct

Criticise ideas as hard as you like, not people. Threats, harassment, discrimination, spam and publishing other people's details are removed, and their authors can be blocked. Report such content with GitHub's own "Report content" link.

## Licence of your contribution

By contributing you agree that your code is published under the [MIT licence](LICENSE) and your texts and translations under [CC BY 4.0](LICENSE-CONTENT), and that you have the right to give them. Do not paste text or code you did not write unless its licence allows it and you name the source. If you used an AI tool, you are responsible for having checked the result.
