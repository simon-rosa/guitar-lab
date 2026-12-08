/** Nom de fichier sûr pour tous les systèmes, à partir d'un titre de morceau. */
/** Noms réservés par Windows : « CON.glab » ne peut pas être créé. */
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

export function safeFileName(title: string): string {
  // eslint-disable-next-line no-control-regex
  let name = (title || 'morceau').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim().slice(0, 80);
  name = name.replace(/[. ]+$/, '').replace(/^\.+/, '');
  if (WINDOWS_RESERVED.test(name)) name = `${name}-`;
  return name || 'morceau';
}
