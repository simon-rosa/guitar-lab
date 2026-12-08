/** Guide de démarrage et aide-mémoire. S'ouvre au premier lancement, puis avec F1 ou « ? ». */
import { useApp } from '../app/store';
import { Modal } from './Modal';
import { tl } from '@guitar-lab/core';

const STEPS: Array<{ title: string; text: string }> = [
  { title: tl('Cliquez sur une corde'), text: tl('Dans la tablature, cliquez sur la ligne de la corde, à l’endroit du temps voulu. Un cadre vermillon montre où la note va s’écrire.') },
  { title: tl('Choisissez la frette'), text: tl('Le sélecteur qui s’ouvre propose les frettes 0 à 24 avec le nom de la note. Le curseur passe ensuite au temps suivant.') },
  { title: tl('Réglez la durée'), text: tl('Noire, croche, blanche… : choisissez la durée dans la barre « Durée » ou dans le sélecteur, avant ou après avoir posé la note.') },
  { title: tl('Écoutez'), text: tl('Appuyez sur Espace ou sur le bouton Lecture (le rond doré). Réglez le tempo (♩ = BPM) et la vitesse de lecture en bas de l’écran.') },
];

const KEYS: Array<[string, string]> = [
  ['0 à 9', tl('Écrire une frette (deux chiffres rapides : 10 à 24)')],
  ['← →', tl('Temps précédent / suivant (→ après la dernière note : ajouter une note)')],
  ['↑ ↓', tl('Corde au-dessus / en dessous')],
  ['= / −', tl('Durée plus courte / plus longue')],
  ['.', tl('Note pointée')],
  ['r', tl('Silence')],
  [tl('Suppr'), tl('Effacer la note, puis le temps')],
  ['h  s  b  v', 'Hammer, slide, bend, vibrato'],
  ['p  x', tl('Palm mute, note étouffée')],
  ['c', tl('Insérer un accord (bibliothèque)')],
  ['Ctrl+D', tl('Dupliquer la mesure ou les mesures sélectionnées')],
  [tl('Alt+Maj+← →'), tl('Déplacer la mesure (ou la sélection) vers la gauche / droite')],
  ['Ctrl+S', tl('Enregistrer dans Mes morceaux')],
  [tl('Ctrl+Maj+O'), tl('Mes morceaux (récents, recherche, favoris)')],
  [tl('Ctrl+Maj+E'), tl('Exporter en audio MP3 ou WAV')],
  [tl('Espace'), tl('Lecture / pause')],
  ['Ctrl+Z / Ctrl+Y', tl('Annuler / rétablir')],
  ['Ctrl+K', tl('Chercher une commande par son nom')],
];

export function HelpDialog() {
  const welcomeDone = useApp((s) => s.welcomeDone);
  const close = () => {
    useApp.getState().setPrefs({ welcomeDone: true });
    useApp.getState().openDialog(null);
  };
  return (
    <Modal
      title={welcomeDone ? tl('Aide') : tl('Bienvenue dans Guitar Lab')}
      wide
      footer={
        <>
          <button type="button" className="ghost" onClick={() => useApp.getState().openDialog('shortcuts')}>
            {tl('Tous les raccourcis…')}</button>
          <button type="button" className="primary" onClick={close}>
            {welcomeDone ? tl('Fermer') : tl('C’est parti')}
          </button>
        </>
      }
    >
      <ol className="steps">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <span className="step-no">{i + 1}</span>
            <div>
              <strong>{s.title}</strong>
              <p>{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
      <h3>{tl('Au clavier, c’est encore plus rapide')}</h3>
      <table className="shortcuts cheat">
        <tbody>
          {KEYS.map(([k, v]) => (
            <tr key={k}>
              <td>
                <kbd>{k}</kbd>
              </td>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="help-topics">
        <section>
          <h3>{tl('Couleurs')}</h3>
          <p>{tl('Le vermillon (rouge d’ampli) montre ce que vous éditez : curseur, sélection, outil actif. La crème (jaune pâle) montre ce qui joue : bouton Lecture, tête de lecture, notes jouées, boucle et métronome actifs. Chaque piste affiche ses cordes en filets ; cliquez sur une piste pour déplier ses réglages (son, ampli, réverbération).')}</p>
        </section>
        <section>
          <h3>{tl('Mesures incomplètes ou plus longues')}</h3>
          <p>{tl('Chaque mesure est complétée automatiquement par des silences (menu Outils pour désactiver) : on peut écouter un morceau inachevé, et une note écrite sur un silence prend sa place. Une mesure encadrée en rouge est incomplète : l’étiquette indique le compte, par exemple « 3½ / 4 temps ».')}</p>
          <p>{tl('Une mesure plus longue que sa signature (5 temps dans une mesure 4/4, par exemple) est jouée en entier : toutes les pistes attendent sa fin avant la mesure suivante, et la signature affichée ne change pas. Elle est entourée de pointillés ; clic droit pour la passer en 5/4 ou reporter le surplus dans la mesure suivante. Affichage → « Signaler les mesures plus longues… » masque ce repère.')}</p>
        </section>
        <section>
          <h3>{tl('Lecture')}</h3>
          <p>{tl('Le bouton Lecture part de la note sélectionnée si vous en avez choisi une depuis l’arrêt, sinon il reprend où la lecture s’était arrêtée. Pendant la lecture, un clic sur une note y fait sauter la musique sans l’arrêter. En bas, le menu de réverbération choisit la salle (de « Pièce » à « Cathédrale ») et le curseur « Réverb » sa quantité.')}</p>
        </section>
        <section>
          <h3>{tl('Ajouter ou supprimer une mesure')}</h3>
          <p>{tl('Le + au début d’une mesure propose « Après » ou « Avant » cette mesure (pour en ajouter une avant la première), chacun « Dans toutes les pistes » (tout le morceau se décale) ou « Dans cette piste seulement » (les autres pistes ne bougent pas). Le − propose les mêmes choix pour supprimer. Aussi au clic droit ; Ctrl+Z annule.')}</p>
        </section>
        <section>
          <h3>{tl('Sélectionner et déplacer')}</h3>
          <p>{tl('Glissez la souris sur la tablature (ou Maj+clic) pour sélectionner plusieurs temps ou mesures, puis copiez, dupliquez ou bouclez. Pour déplacer des mesures, attrapez la poignée ⠿ en haut à droite d’une mesure et déposez-la ailleurs (avec une sélection, tout le bloc suit).')}</p>
        </section>
        <section>
          <h3>{tl('Techniques et sons')}</h3>
          <p>{tl('Les menus « Bend » et « Slide » règlent la hauteur et la direction ; « Plus… » ajoute D.C., D.S. et Coda. Dans le panneau Pistes, « Son » choisit clean, crunch ou distorsion (guitare), ou le synthé (leads, nappes, basses) ; « Réverb » règle la part de réverbération de la piste ; « Ampli » simule un ampli (Clean, Crunch, Lead, Métal) dont « Gain » règle la saturation : avec un ampli, partez du son « Électrique clean ».')}</p>
        </section>
        <section>
          <h3>{tl('Écran partagé')}</h3>
          <p>{tl('Affichage → « Écran partagé » (Ctrl+\\ ou Ctrl+Maj+D) : deux pistes côte à côte, chacune modifiable. Le menu en haut de chaque volet choisit sa piste, « Synchronisés » les fait défiler ensemble ou séparément. Le son vient du volet gauche ; à droite, la mesure jouée est surlignée.')}</p>
        </section>
        <section>
          <h3>{tl('Importer et assembler')}</h3>
          <p>{tl('Fichier → « Importer » lit les fichiers GP (.gp, .gp5…), MusicXML, tablature texte et MIDI (une piste par instrument, accords placés sur les cordes, triolets reconnus). Fichier → « Assembler avec un autre morceau » le met à la suite, en même temps, ou bloc par bloc.')}</p>
        </section>
        <section>
          <h3>{tl('Transcrire et partager')}</h3>
          <p>{tl('Outils → « Transcrire un enregistrement » écrit la tablature d’une mélodie jouée au micro ou d’un fichier audio, une note à la fois. Clic droit → « Commenter la mesure » ouvre une discussion ; Fichier → « Partager » envoie le fichier avec ses commentaires, et « Historique des versions » revient à un état précédent.')}</p>
        </section>
        <section>
          <h3>{tl('Astuce')}</h3>
          <p>{tl('Le manche en bas de l’écran sert aussi à saisir : un clic sur une case écrit la note. Le sélecteur de cases s’ouvre au clic, au double-clic ou jamais (réglage dans la barre ou le menu Outils).')}</p>
        </section>
      </div>
    </Modal>
  );
}
