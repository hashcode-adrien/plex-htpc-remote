/** Langue de l'interface : français si le téléphone est en français, sinon anglais (l'API lit de même Accept-Language). */
export const french = /^fr\b/i.test(navigator.language);

/** Texte de l'interface : les deux langues côte à côte, à l'endroit où il sert. */
export const t = (fr: string, en: string) => (french ? fr : en);
