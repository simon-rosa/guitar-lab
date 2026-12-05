/** Guide de démarrage et aide-mémoire. S'ouvre au premier lancement, puis avec F1 ou « ? ». */
import { useApp } from '../app/store';
import { Modal } from './Modal';

const STEPS: Array<{ title: string; text: string }> = [
  { title: 'Cliquez sur une corde', text: 'Dans la tablature, cliquez sur la ligne de la corde, à l’endroit du temps voulu. Un cadre orange montre où la note va s’écrire.' },
  { title: 'Choisissez la frette', text: 'Le sélecteur qui s’ouvre propose les frettes 0 à 24 avec le nom de la note. Le curseur passe ensuite au temps suivant.' },
  { title: 'Réglez la durée', text: 'Noire, croche, blanche… : choisissez la durée dans la barre « Durée » ou dans le sélecteur, avant ou après avoir posé la note.' },
  { title: 'Écoutez', text: 'Appuyez sur Espace ou sur ▶. Réglez le tempo (♩ = BPM) et la vitesse de lecture en bas de l’écran.' },
];

const KEYS: Array<[string, string]> = [
  ['0 à 9', 'Écrire une frette (deux chiffres rapides : 10 à 24)'],
  ['← →', 'Temps précédent / suivant (→ après la dernière note : ajouter une note)'],
  ['↑ ↓', 'Corde au-dessus / en dessous'],
  ['= / −', 'Durée plus courte / plus longue'],
  ['.', 'Note pointée'],
  ['r', 'Silence'],
  ['Suppr', 'Effacer la note, puis le temps'],
  ['h  s  b  v', 'Hammer, slide, bend, vibrato'],
  ['p  x', 'Palm mute, note étouffée'],
  ['c', 'Insérer un accord (bibliothèque)'],
  ['Ctrl+D', 'Dupliquer la mesure ou les mesures sélectionnées'],
  ['Alt+Maj+← →', 'Déplacer la mesure (ou la sélection) vers la gauche / droite'],
  ['Ctrl+S', 'Enregistrer dans Mes morceaux'],
  ['Ctrl+Maj+O', 'Mes morceaux (récents, recherche, favoris)'],
  ['Ctrl+Maj+E', 'Exporter en audio MP3 ou WAV'],
  ['Espace', 'Lecture / pause'],
  ['Ctrl+Z / Ctrl+Y', 'Annuler / rétablir'],
  ['Ctrl+K', 'Chercher une commande par son nom'],
];

export function HelpDialog() {
  const welcomeDone = useApp((s) => s.welcomeDone);
  const close = () => {
    useApp.getState().setPrefs({ welcomeDone: true });
    useApp.getState().openDialog(null);
  };
  return (
    <Modal
      title={welcomeDone ? 'Aide' : 'Bienvenue dans Guitar Lab'}
      wide
      footer={
        <>
          <button type="button" className="ghost" onClick={() => useApp.getState().openDialog('shortcuts')}>
            Tous les raccourcis…
          </button>
          <button type="button" className="primary" onClick={close}>
            {welcomeDone ? 'Fermer' : 'C’est parti'}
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
      <h3>Au clavier, c’est encore plus rapide</h3>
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
      <p className="hint">
        Chaque mesure est complétée automatiquement par des silences (menu Outils pour désactiver) : on peut écouter un morceau inachevé, et une note écrite sur un silence prend sa place. Une mesure encadrée en rouge a une durée totale qui ne correspond pas à sa signature : l’étiquette indique le compte, par exemple « 3½ / 4 temps » (il manque ½ temps) ou « 5 / 4 temps » (1 temps en trop). Ajoutez, retirez ou changez la durée de notes jusqu’à ce que le rouge disparaisse.
        <br />
        Écran partagé (Affichage → « Écran partagé », Ctrl+\ ou Ctrl+Maj+D) : deux pistes côte à côte, chacune modifiable ; le menu en haut de chaque volet choisit sa piste, 🔗 les fait défiler ensemble ou séparément, ✕ ferme. Le son vient du volet gauche ; à droite, la mesure jouée est surlignée.
        <br />
        Ajouter une mesure : le + au début d’une mesure propose « Après » ou « Avant » cette mesure (pour en ajouter une avant la première), chacun « Dans toutes les pistes » (tout le morceau se décale) ou « Dans cette piste seulement » (les autres pistes ne bougent pas). Aussi au clic droit. Le − propose les mêmes choix pour supprimer : « Dans toutes les pistes » (tout le morceau recule) ou « Dans cette piste seulement » (seule cette piste recule, une mesure vide la complète à la fin).
        <br />
        Déplacer des mesures : attrapez la poignée ⠿ en haut à droite d’une mesure et déposez-la ailleurs (avec une sélection, tout le bloc suit).
        Pendant la lecture, un clic sur une note y fait sauter la musique sans l’arrêter.
        Lecture : ▶ part de la note sélectionnée si vous en avez choisi une depuis l’arrêt, sinon il reprend où la lecture s’était arrêtée.
        <br />
        Sélection : glissez la souris sur la tablature (ou Maj+clic) pour sélectionner plusieurs temps ou mesures, puis copiez, dupliquez ou bouclez.
        Les menus « Bend ▾ » et « Slide ▾ » règlent la hauteur et la direction ; « Son » dans le panneau Pistes choisit clean, crunch ou distorsion (guitare), le kit de la batterie (808/909, électronique, jazz…) ou le synthé (leads, nappes, basses synthé) — « + Piste » propose aussi « Synthé lead », « Synthé nappe », « Basse synthé » et « Batterie électronique » ; en bas, le menu de réverbération choisit la salle (de « Pièce » à « Grande salle — ballade 80s » et « Cathédrale ») et le curseur « Réverb » sa quantité ; dans le panneau Pistes, le curseur « Réverb » de chaque piste règle sa part (0 % : son sec, 100 % : toute la réverbération) ; « Ampli » fait passer la piste dans un ampli simulé (Clean, Crunch, Lead, Métal) dont « Gain » règle la saturation — avec un ampli, partez du son « Électrique clean » ; « Plus… » ajoute D.C., D.S. et Coda.
        <br />
        Transcrire : Outils → « Transcrire un enregistrement » écrit la tablature d’une mélodie jouée au micro (avec décompte) ou d’un fichier audio, une note à la fois.
        Travailler à plusieurs : clic droit → « Commenter la mesure » (panneau Commentaires, avec réponses) ; Fichier → « Partager » envoie le fichier avec ses commentaires
        et récupère ceux d’une copie reçue ; Fichier → « Historique des versions » permet de revenir à un état précédent.
        <br />
        Assembler : Fichier → « Assembler avec un autre morceau » met un morceau à la suite (avant ou après) ou en même temps que celui-ci,
        ou bloc par bloc (garder, retirer, réordonner, superposer) ; ses pistes vont à part ou dans les vôtres.
        Le sélecteur de cases s’ouvre au clic, au double-clic ou jamais (réglage dans la barre ou le menu Outils).
        <br />
        Importer : Fichier → « Ouvrir » lit les fichiers Guitar Pro (.gp, .gp5…), MusicXML, tablature texte et MIDI (.mid) ; un MIDI devient une tablature
        (une piste par instrument, accords placés sur les cordes, triolets reconnus, notes jouées en direct calées sur la grille) ; les claviers et vents s’affichent en partition seule.
        <br />
        Astuce : le manche en bas de l’écran sert aussi à saisir, un clic sur une case écrit la note. Le bouton « Tablature / Tab + partition / Partition » change les portées affichées.
      </p>
    </Modal>
  );
}
