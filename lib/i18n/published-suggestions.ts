import type { Dictionary } from './tr';
import type { Locale } from './locales';

/**
 * Suggestions are private unless purposes.suggestion.publishToGitHub is on. While it is on, each one becomes
 * a public GitHub issue, and these texts replace the ones that promise that only the editor reads them.
 */
type Texts = {
  closingText: string;
  proposeText: string;
  proposeIntro: string;
  warning: string;
  /** Replaces privacy.rawText; the second part is left out while public comments are off. */
  rawSuggestion: string;
  rawComment: string;
  h2: string;
  /** Added to the answer about who owns what a visitor writes. */
  licence: string;
};

const TEXTS: Record<Locale, Texts> = {
  tr: {
    closingText: 'Yeni bir ilke öner veya var olan birinin nasıl düzeleceğini yaz. Adın ve e-postan istenmez; önerin GitHub’da herkesin tartışabileceği bir konu olur.',
    proposeText: 'Metin için düzeltme veya ekleme öner. Önerin GitHub’da adın olmadan, herkese açık yayımlanır. GitHub hesabı gerekmez.',
    proposeIntro: 'Yeni bir ilke önerebilir, var olan bir ilkede değişiklik isteyebilir veya genel görüşünü yazabilirsin. Gönderdiğin yazı GitHub’da bir tartışma konusu olur. Kabul edilen öneriler metne bir sonraki sürümde girer.',
    warning: '<b>Yazdığın herkese açık yayımlanır:</b> adın olmadan, GitHub’da. Kişisel bilgi, sağlık bilgisi, işyeri adı veya işyerine ait gizli bilgi yazma.',
    rawSuggestion: 'Önerin adın olmadan GitHub’da herkese açık yayımlanır: arama motorları ve başka kişiler onu kopyalayabilir. Geri çektiğinde GitHub’daki yazını da kaldırırız. Oradan tamamen silinmesi birkaç gün sürebilir; bu sürede eski metin GitHub’ın düzenleme geçmişinde görülebilir. Başkalarının aldığı kopyaları silemeyiz.',
    rawComment: 'Yorumun da herkese açıktır. Yorumunu sildiğinde bizim sitemizden kalkar.',
    h2: '<b>Düzeltme:</b> Yayımlanan bir öneriyi düzeltmek için onu geri çek ve yenisini gönder.',
    licence: 'Önerini adın olmadan GitHub’da yayımlamamıza da izin verirsin; istediğin an geri çekebilirsin.',
  },
  en: {
    closingText: 'Suggest a new principle, or tell us how to improve an existing one. We do not ask for your name or email. Your suggestion becomes a topic on GitHub that everyone can discuss.',
    proposeText: 'Suggest a correction or an addition to the text. Your suggestion is published on GitHub for everyone to read, without your name. You do not need a GitHub account.',
    proposeIntro: 'You can suggest a new principle, ask for a change to an existing one or share your general view. What you send becomes a discussion topic on GitHub. Accepted suggestions go into the next version of the text.',
    warning: '<b>What you write is published for everyone to read:</b> on GitHub, without your name. Do not include personal information, health information, workplace names or confidential workplace information.',
    rawSuggestion: 'Your suggestion is published on GitHub without your name, for everyone to read: search engines and other people can copy it. When you withdraw it, we also remove it from GitHub. Complete deletion there can take a few days; until then the old text may be visible in GitHub’s edit history. We cannot delete copies that others have made.',
    rawComment: 'Your comment is public too. When you delete it, it is removed from our site.',
    h2: '<b>Correction:</b> to correct a published suggestion, withdraw it and send a new one.',
    licence: 'You also allow us to publish your suggestion on GitHub without your name; you can withdraw it at any time.',
  },
  es: {
    closingText: 'Propón un principio nuevo o cuéntanos cómo mejorarías uno de los actuales. No te pedimos nombre ni correo; tu propuesta se convierte en un tema de GitHub que cualquiera puede debatir.',
    proposeText: 'Propón una corrección o un añadido al texto. Tu propuesta se publica en GitHub sin tu nombre y a la vista de todo el mundo. No necesitas una cuenta de GitHub.',
    proposeIntro: 'Puedes proponer un principio nuevo, pedir un cambio en uno actual o darnos tu opinión general. Lo que envíes se convierte en un tema de debate en GitHub. Las propuestas aceptadas entran en la siguiente versión del texto.',
    warning: '<b>Lo que escribas se publica a la vista de todo el mundo:</b> en GitHub y sin tu nombre. No escribas datos personales, datos de salud, el nombre de tu empresa ni información confidencial del trabajo.',
    rawSuggestion: 'Tu propuesta se publica en GitHub sin tu nombre y a la vista de todo el mundo: los buscadores y otras personas pueden copiarla. Si la retiras, también la quitamos de GitHub. Su eliminación completa allí puede tardar unos días; mientras tanto, el texto anterior puede verse en el historial de ediciones de GitHub. No podemos eliminar las copias que hayan hecho otros.',
    rawComment: 'Tu comentario también es público. Si lo eliminas, desaparece de nuestro sitio.',
    h2: '<b>Rectificación:</b> para corregir una propuesta publicada, retírala y envía otra.',
    licence: 'También nos permites publicar tu propuesta en GitHub sin tu nombre; puedes retirarla cuando quieras.',
  },
  fr: {
    closingText: 'Propose un nouveau principe ou explique comment en améliorer un. Ni ton nom ni ton e-mail ne sont demandés ; ta proposition devient un sujet GitHub dont tout le monde peut discuter.',
    proposeText: 'Propose une correction ou un ajout au texte. Ta proposition est publiée sur GitHub, sans ton nom et visible par tout le monde. Tu n’as pas besoin de compte GitHub.',
    proposeIntro: 'Tu peux proposer un nouveau principe, demander la modification d’un principe existant ou donner ton avis général. Ton envoi devient un sujet de discussion sur GitHub. Les propositions acceptées entrent dans la version suivante du texte.',
    warning: '<b>Ce que tu écris est publié et visible par tout le monde :</b> sur GitHub, sans ton nom. N’écris ni informations personnelles, ni informations de santé, ni nom d’entreprise, ni informations confidentielles de ton travail.',
    rawSuggestion: 'Ta proposition est publiée sur GitHub sans ton nom et visible par tout le monde : des moteurs de recherche et d’autres personnes peuvent la copier. Quand tu la retires, nous la retirons aussi de GitHub. Sa suppression complète peut y prendre quelques jours ; d’ici là, l’ancien texte peut rester visible dans l’historique des modifications de GitHub. Nous ne pouvons pas effacer les copies faites par d’autres.',
    rawComment: 'Ton commentaire est public lui aussi. Quand tu le supprimes, il disparaît de notre site.',
    h2: '<b>Rectification :</b> pour corriger une proposition publiée, retire-la et envoies-en une nouvelle.',
    licence: 'Tu nous autorises aussi à publier ta proposition sur GitHub sans ton nom ; tu peux la retirer à tout moment.',
  },
  nl: {
    closingText: 'Stel een nieuw principe voor of schrijf hoe een bestaand principe beter kan. We vragen niet om je naam of e-mailadres; je voorstel wordt een onderwerp op GitHub waarover iedereen kan meepraten.',
    proposeText: 'Stel een verbetering van of aanvulling op de tekst voor. Je voorstel komt zonder je naam op GitHub, zichtbaar voor iedereen. Je hebt geen GitHub-account nodig.',
    proposeIntro: 'Je kunt een nieuw principe voorstellen, om een wijziging van een bestaand principe vragen of je algemene mening geven. Wat je instuurt, wordt een discussieonderwerp op GitHub. Voorstellen die worden overgenomen, komen in de volgende versie van de tekst.',
    warning: '<b>Wat je schrijft, wordt openbaar gepubliceerd:</b> op GitHub, zonder je naam. Vermeld geen persoonlijke gegevens, gezondheidsgegevens, werkgever of vertrouwelijke informatie van je werk.',
    rawSuggestion: 'Je voorstel wordt zonder je naam openbaar gepubliceerd op GitHub: zoekmachines en andere mensen kunnen het kopiëren. Trek je het in, dan halen we het ook van GitHub. Volledige verwijdering daar kan een paar dagen duren; tot die tijd kan de oude tekst zichtbaar zijn in de bewerkingsgeschiedenis van GitHub. Kopieën die anderen hebben gemaakt, kunnen we niet verwijderen.',
    rawComment: 'Ook je reactie is openbaar. Verwijder je die, dan verdwijnt ze van onze site.',
    h2: '<b>Correctie:</b> wil je een gepubliceerd voorstel corrigeren, trek het dan in en stuur een nieuw voorstel.',
    licence: 'Je geeft ons ook toestemming om je voorstel zonder je naam op GitHub te publiceren; je kunt het op elk moment intrekken.',
  },
  de: {
    closingText: 'Schlage einen neuen Grundsatz vor oder beschreibe, wie ein bestehender besser wird. Nach Name und E-Mail-Adresse fragen wir nicht; dein Vorschlag wird zu einem Thema auf GitHub, über das alle diskutieren können.',
    proposeText: 'Schlage eine Korrektur oder Ergänzung für den Text vor. Dein Vorschlag wird ohne deinen Namen und für alle sichtbar auf GitHub veröffentlicht. Ein GitHub-Konto brauchst du nicht.',
    proposeIntro: 'Du kannst einen neuen Grundsatz vorschlagen, eine Änderung an einem bestehenden anregen oder uns allgemein deine Meinung schreiben. Deine Einsendung wird zu einem Diskussionsthema auf GitHub. Angenommene Vorschläge kommen in die nächste Version des Textes.',
    warning: '<b>Was du schreibst, wird für alle sichtbar veröffentlicht:</b> auf GitHub, ohne deinen Namen. Schreib keine persönlichen Angaben, Gesundheitsdaten, Firmennamen oder vertraulichen Informationen aus deinem Betrieb hinein.',
    rawSuggestion: 'Dein Vorschlag wird ohne deinen Namen und für alle sichtbar auf GitHub veröffentlicht: Suchmaschinen und andere Personen können ihn kopieren. Ziehst du ihn zurück, entfernen wir ihn auch von GitHub. Bis er dort vollständig gelöscht ist, kann es einige Tage dauern; so lange kann der alte Text im Bearbeitungsverlauf von GitHub sichtbar sein. Kopien, die andere gemacht haben, können wir nicht löschen.',
    rawComment: 'Auch dein Kommentar ist öffentlich. Löschst du ihn, verschwindet er von unserer Website.',
    h2: '<b>Berichtigung:</b> Um einen veröffentlichten Vorschlag zu berichtigen, zieh ihn zurück und sende einen neuen.',
    licence: 'Du erlaubst uns auch, deinen Vorschlag ohne deinen Namen auf GitHub zu veröffentlichen; du kannst ihn jederzeit zurückziehen.',
  },
};

/** The dictionary for a site that publishes suggestions. Apply it after withoutComments(). */
export function withPublishedSuggestions(locale: Locale, s: Dictionary, comments: boolean): Dictionary {
  const t = TEXTS[locale];
  // The answer about ownership is the one that mentions the manifesto text and follows the comment rules, if there are any.
  const ownership = s.terms.items.length > 5 ? 5 : 1;
  return {
    ...s,
    home: { ...s.home, closingText: t.closingText },
    principle: { ...s.principle, proposeText: t.proposeText },
    suggestion: { ...s.suggestion, warning: t.warning },
    participation: { ...s.participation, proposeIntro: t.proposeIntro },
    terms: { ...s.terms, items: s.terms.items.map((item, i) => (i === ownership ? { ...item, a: `${item.a} ${t.licence}` } : item)) },
    privacy: { ...s.privacy, rawText: comments ? `${t.rawSuggestion} ${t.rawComment}` : t.rawSuggestion, h2: t.h2 },
  };
}
