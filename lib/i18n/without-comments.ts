import type { Dictionary } from './tr';
import type { Locale } from './locales';

/**
 * Public comments are a separate switch (purposes.comment.enabled) and start switched off in live
 * mode. While they are off, no page may describe them: these texts replace the ones that do.
 */
type Texts = {
  terms: string;
  termsDescription: string;
  ownership: string;
  contactIntro: string;
  participationIntro: string;
  closed: string;
  empty: string;
  spot: string;
  s1: string;
  h3: string;
};

const TEXTS: Record<Locale, Texts> = {
  tr: {
    terms: 'Kullanım koşulları',
    termsDescription: 'Kimler katılabilir, yazdıkların nasıl kullanılır, site neyi garanti etmez?',
    ownership: 'Senin. Önerini düzenleyerek manifestoda kullanmamıza izin verirsin. Yayımlanmış bir sürüme giren öneri o sürümde kalır.',
    contactIntro: 'Kişisel verilerinle ilgili talepler ve itirazlar için bu adrese yaz.',
    participationIntro: 'İmzanı ve önerilerini buradan yönetirsin. Burada yalnızca bu tarayıcıya bağlı kayıtların görünür.',
    closed: '<b>Şu anda yeni imza ve öneri alınmıyor.</b> Önceki kayıtlarını görebilir, indirebilir ve silebilirsin.',
    empty: 'İmza verdiğinde veya öneri gönderdiğinde burada görürsün.',
    spot: 'imza veya öneri gönderdiğinde',
    s1: 'İmzanı veya önerini geri çektiğinde',
    h3: '<b>Geri çekme ve silme:</b> İmzanı ve önerini tek tek veya hepsini birden silebilirsin.',
  },
  en: {
    terms: 'Terms of use',
    termsDescription: 'Who can take part, how we use what you write and what the site does not guarantee.',
    ownership: 'You do. You allow us to edit your suggestion and use it in the manifesto. A suggestion that has become part of a published version stays in that version.',
    contactIntro: 'Write to this address for requests about your personal data and for objections.',
    participationIntro: 'Manage your signature and suggestions here. You only see the records tied to this browser.',
    closed: '<b>New signatures and suggestions are closed at the moment.</b> You can still view, download and delete your earlier records.',
    empty: 'When you sign or send a suggestion, you will see it here.',
    spot: 'when you sign or send a suggestion',
    s1: 'your signature or suggestion',
    h3: '<b>Withdrawal and erasure:</b> you can delete your signature and suggestions one by one or all at once.',
  },
  es: {
    terms: 'Condiciones de uso',
    termsDescription: '¿Quién puede participar, cómo usamos lo que escribes y qué no garantiza el sitio?',
    ownership: 'Tuyo. Nos das permiso para usar tu propuesta, con los cambios de redacción necesarios, en el manifiesto. Una propuesta incorporada a una versión publicada permanece en esa versión.',
    contactIntro: 'Escribe a esta dirección para solicitudes sobre tus datos personales y reclamaciones.',
    participationIntro: 'Aquí gestionas tu firma y tus propuestas. Solo se muestran los registros vinculados a este navegador.',
    closed: '<b>Ahora mismo no se admiten firmas ni propuestas.</b> Puedes ver, descargar y eliminar los registros que ya tengas.',
    empty: 'Cuando firmes o envíes una propuesta, lo verás aquí.',
    spot: 'cuando firmas o envías una propuesta',
    s1: 'tu firma o tu propuesta',
    h3: '<b>Retirada y supresión:</b> puedes eliminar tu firma y tu propuesta una a una o ambas a la vez.',
  },
  fr: {
    terms: 'Conditions d’utilisation',
    termsDescription: 'Qui peut participer, comment nous utilisons ce que tu écris et ce que le site ne garantit pas.',
    ownership: 'À toi. Tu nous autorises à remanier ta proposition et à l’utiliser dans le manifeste. Une proposition entrée dans une version publiée reste dans cette version.',
    contactIntro: 'Écris à cette adresse pour toute demande sur tes données personnelles ou pour contester une décision.',
    participationIntro: 'C’est ici que tu gères ta signature et tes propositions. Seules les contributions liées à ce navigateur sont affichées.',
    closed: '<b>Les signatures et les propositions sont fermées pour le moment.</b> Tu peux voir, télécharger et supprimer tes contributions précédentes.',
    empty: 'Tes signatures et propositions apparaîtront ici.',
    spot: 'si tu signes ou envoies une proposition',
    s1: 'ta signature ou ta proposition',
    h3: '<b>Retrait et effacement :</b> tu peux supprimer ta signature et ta proposition une par une ou les deux à la fois.',
  },
  nl: {
    terms: 'Gebruiksvoorwaarden',
    termsDescription: 'Wie kan meedoen, hoe gebruiken we wat je schrijft en wat garandeert de site niet?',
    ownership: 'Van jou. Je staat ons toe je voorstel, eventueel bewerkt, in het manifest te gebruiken. Een voorstel dat in een gepubliceerde versie staat, blijft in die versie staan.',
    contactIntro: 'Schrijf naar dit adres voor verzoeken over je persoonsgegevens en voor bezwaren.',
    participationIntro: 'Hier beheer je je ondertekening en je voorstellen. Je ziet alleen de gegevens die aan deze browser zijn gekoppeld.',
    closed: '<b>Ondertekenen en voorstellen insturen kan op dit moment niet.</b> Je kunt je eerdere gegevens wel bekijken, downloaden en verwijderen.',
    empty: 'Zodra je ondertekent of een voorstel instuurt, zie je dat hier.',
    spot: 'wanneer je ondertekent of een voorstel instuurt',
    s1: 'je ondertekening of voorstel',
    h3: '<b>Intrekken en verwijderen:</b> je kunt je ondertekening en voorstel een voor een of allebei tegelijk verwijderen.',
  },
  de: {
    terms: 'Nutzungsbedingungen',
    termsDescription: 'Wer kann mitmachen, wie verwenden wir, was du schreibst, und was garantiert die Website nicht?',
    ownership: 'Dir. Du erlaubst uns, deinen Vorschlag, auch bearbeitet, im Manifest zu verwenden. Ein Vorschlag, der in eine veröffentlichte Version eingegangen ist, bleibt in dieser Version.',
    contactIntro: 'Schreib an diese Adresse, wenn es um deine personenbezogenen Daten oder einen Widerspruch geht.',
    participationIntro: 'Hier verwaltest du deine Unterschrift und deine Vorschläge. Du siehst nur die Einträge, die zu diesem Browser gehören.',
    closed: '<b>Zurzeit nehmen wir keine neuen Unterschriften und Vorschläge an.</b> Deine bisherigen Einträge kannst du ansehen, herunterladen und löschen.',
    empty: 'Wenn du unterzeichnest oder einen Vorschlag sendest, siehst du es hier.',
    spot: 'wenn du unterzeichnest oder einen Vorschlag sendest',
    s1: 'deine Unterschrift oder deinen Vorschlag',
    h3: '<b>Rücknahme und Löschung:</b> Unterschrift und Vorschläge kannst du einzeln oder alle auf einmal löschen.',
  },
};

/** Parts of the full texts that name comments; replaced by the shorter wording above. */
const FRAGMENTS: Record<Locale, { spot: string; s1: string }> = {
  tr: { spot: 'imza, öneri veya yorum gönderdiğinde', s1: 'İmzanı, önerini veya yorumunu geri çektiğinde' },
  en: { spot: 'when you send a signature, a suggestion or a comment', s1: 'your signature, suggestion or comment' },
  es: { spot: 'cuando envías una firma, una propuesta o un comentario', s1: 'tu firma, tu propuesta o tu comentario' },
  fr: { spot: 'si tu envoies une signature, une proposition ou un commentaire', s1: 'ta signature, ta proposition ou ton commentaire' },
  nl: { spot: 'wanneer je ondertekent, een voorstel instuurt of een reactie plaatst', s1: 'je ondertekening, voorstel of reactie' },
  de: { spot: 'wenn du eine Unterschrift, einen Vorschlag oder einen Kommentar sendest', s1: 'deine Unterschrift, deinen Vorschlag oder deinen Kommentar' },
};

const sentences = (text: string) => text.split(/(?<=[.!?])\s+/);

/** The dictionary for a site without public comments. */
export function withoutComments(locale: Locale, s: Dictionary): Dictionary {
  const t = TEXTS[locale];
  const f = FRAGMENTS[locale];
  const [who, , , , , ownership, sharing, liability, changes] = s.terms.items;
  return {
    ...s,
    site: { ...s.site, terms: t.terms },
    principle: { ...s.principle, proposeText: sentences(s.principle.proposeText).slice(0, 2).join(' ') },
    terms: { ...s.terms, title: t.terms, description: t.termsDescription, items: [who, { ...ownership, a: t.ownership }, sharing, { ...liability, a: sentences(liability.a).slice(2).join(' ') }, changes] },
    contact: { ...s.contact, intro: t.contactIntro },
    participation: { ...s.participation, intro: t.participationIntro, closed: t.closed },
    manager: { ...s.manager, emptyTitle: `${/^<b>.*?<\/b>/.exec(s.manager.emptyTitle)?.[0] ?? ''} ${t.empty}` },
    privacy: {
      ...s.privacy,
      spot: s.privacy.spot.replace(f.spot, t.spot),
      rawText: sentences(s.privacy.rawText)[0],
      s1: s.privacy.s1.replace(f.s1, t.s1),
      h3: t.h3,
    },
  };
}
