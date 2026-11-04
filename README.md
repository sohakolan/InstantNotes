<p align="center"><img src="static/logo.png" width="96" height="96" alt="InstantNotes" /></p>

# InstantNotes — Zinc natif

Des notes Markdown et un historique du presse-papiers sur macOS. L’interface est dessinée par **Zinc**, sans Tauri, Svelte, WebView ni navigateur embarqué.

## Compiler et lancer

Prérequis : macOS Apple Silicon, les outils Xcode, CMake, Python 3, Rust/Cargo et le checkout Zinc voisin (`../zinc`). Node.js et npm ne sont plus nécessaires.

```sh
make dev
make check
make build
```

Le premier lancement compile le moteur Zinc depuis ses sources dans `.zinc-engine` et les plugins dans `.zinc-cache`. Le code de Zinc n’est pas modifié. Pour utiliser un autre checkout :

```sh
ZINC_ROOT=/chemin/vers/zinc make dev
```

Après une mise à jour du checkout Zinc, `make engine` recompile le moteur. `make dev` lance le programme ; relance-le après une modification. `make run` compile puis ouvre le bundle.

Livrables de `make build` :

- `dist/InstantNotes-macos/InstantNotes.app`
- `dist/InstantNotes-0.4.0.dmg`

Le bundle est autonome et signé localement, sans notarisation Apple. Il ne nécessite pas Zinc installé sur la machine de destination. Les anciennes releases et le cask Homebrew restent sur leur version publiée tant qu’une release Zinc n’a pas été publiée.

## Notes

Choisis ton dossier de notes au premier lancement. L’explorateur recherche les fichiers, crée des notes et des dossiers, et renomme ou déplace les éléments : renseigne `dossier/nom.md` pour un déplacement. Glisse une note sur un dossier pour la déplacer, ou sur « Dossier de notes » pour revenir à la racine. Double-clique sur son nom pour le modifier directement (Entrée valide, Échap annule). Le clic droit affiche les actions. Clique sur l’icône ou la flèche d’une ligne, ou appuie sur Entrée, pour l’ouvrir. Les actions ciblent l’élément sélectionné. La suppression demande confirmation et est définitive.

L’éditeur natif conserve les numéros de ligne, la coloration Markdown, l’annulation et la sauvegarde automatique. Tab indente les lignes sélectionnées ; Maj+Tab désindente. Les réglages permettent de choisir des espaces (1 à 8 par niveau) ou de vraies tabulations. Entrée reprend l’indentation courante. Le mode **Lecture** affiche les titres, listes, tâches, citations, tableaux et blocs de code grâce à un parseur CommonMark. Les liens `[[Note]]`, `[[dossier/Note|Libellé]]` et Markdown apparaissent avec une action de navigation sous leur paragraphe. **Lien** insère un lien vers une note existante ; suivre un lien inexistant propose de créer la note.

Les liens ne sont pas réécrits lors des renommages. Le HTML brut n’est pas interprété. Les images Markdown et les ancres de titres ne disposent pas encore d’un rendu ou d’une navigation dédiés.

### Ouvrir ou créer avec ⌘P

La palette s’ouvre dans le panneau courant sans déplacer ni agrandir la fenêtre. Saisis un nom ou un chemin, choisis une proposition avec ↑/↓, complète avec Tab et valide avec Entrée. Une proposition « Créer » apparaît pour un nouveau nom. Par exemple, `Dev/PHP/Premier cours` crée `Dev/PHP/Premier cours.md` et les dossiers manquants : le dossier `Dev` et ses fichiers existants sont conservés. Une note existante est ouverte sans écraser son contenu. Échap ferme la palette et rend le focus à l’éditeur.

## Panneau et clavier

L’application démarre en panneau flottant sans barre de titre, au-dessus des autres fenêtres et disponible sur tous les bureaux. Le bouton d’organisation affiche la liste des notes dans le même panneau, sans le déplacer ni ouvrir de fenêtre centrée. Le panneau se cale sur la zone utile de l’écran, au-dessus des autres fenêtres. Le logo d’origine reste dans la barre de menus : un clic ouvre les actions, dont **Quitter InstantNotes** (après sauvegarde).

| Raccourci | Action |
| --- | --- |
| Ctrl + Cmd + Option + J | Ouvrir les notes ; répéter pour masquer le panneau actif |
| Ctrl + Cmd + Option + C | Ouvrir le presse-papiers |
| Ctrl + Cmd + Option + Maj + J | Créer immédiatement une note |
| Cmd + N | Créer une note nommée |
| Cmd + P | Ouvrir la palette de recherche / création |
| Cmd + S | Enregistrer |
| Cmd + X | Couper la sélection, ou la ligne entière sans sélection |
| Cmd + Option + ↑ / ↓ | Ajouter un curseur au-dessus / en dessous |
| Option + ↑ / ↓ | Déplacer les lignes |
| Option + Maj + ↑ / ↓ | Dupliquer les lignes au-dessus / en dessous |
| Cmd + L / Cmd + Maj + L | Sélectionner les lignes / toutes les occurrences |
| Option + ← / → | Déplacer par mot (Maj étend la sélection) |
| Cmd + ← / → / ↑ / ↓ | Début ou fin de ligne / document (Maj étend la sélection) |
| Cmd + Entrée / Cmd + Maj + Entrée | Insérer une ligne en dessous / au-dessus |
| Cmd + D / Cmd + Maj + D | Sélection suivante / dupliquer la ligne |
| Tab / Maj + Tab | Indenter / désindenter |
| F2 | Renommer ou déplacer la sélection |
| Échap | Fermer le formulaire, les réglages ou le panneau |
| Flèches puis Espace | Sélectionner puis recopier un élément du presse-papiers |

Les raccourcis globaux, le thème clair/sombre, la taille du texte et la largeur du panneau se règlent dans l’application. Quitte l’ancienne instance d’InstantNotes avant d’utiliser les mêmes raccourcis globaux.

## Presse-papiers

Le presse-papiers sous les notes conserve textes et images PNG/TIFF avec leur application source. Recherche, pause, recopie et suppression sont disponibles. L’interface charge 20 éléments par page ; les originaux restent en mémoire, sans limite de nombre, jusqu’à la fermeture de l’application. Rien de cet historique n’est écrit dans le vault ou dans Git.

La capture conserve les protections existantes : les contenus marqués confidentiels ou temporaires sont ignorés ; les textes sont limités à 256 Kio, les images à 8 Mio et 8192 pixels par côté. Une copie sensible sans marqueur peut être capturée. Le contrôle s’effectue toutes les 600 ms ; des copies rapprochées peuvent être manquées.

## Données et Git

Les fichiers `.md` restent au même endroit et compatibles avec Obsidian. Les préférences sont reprises dans `~/Library/Application Support/com.sohane.instantnotes/settings.json` ; les clés inconnues sont conservées. Les anciennes options de police restent dans ce fichier. Le curseur natif est fixe et fluide par défaut ; les réglages Éditeur permettent d’activer le clignotement ou de désactiver le mouvement. Cette nouvelle préférence remplace le comportement du curseur Tauri à la première migration.

Git local, dépôt distant et envoi manuel, après édition, horaire ou quotidien sont disponibles. Les opérations Git et les accès disque sont sérialisés sur un worker natif : une opération longue ne bloque pas le rendu. L’envoi utilise le `git` du système et ses identifiants configurés.

## Structure et vérifications

- `native/` : interface et état en TypeScript/TSX Zinc.
- `plugins/notes/` : plugin natif Zinc ; le Rust conservé gère fichiers, Git, Markdown et presse-papiers. La petite couche Objective-C++ règle le panneau macOS.
- `tests/native/` : parcours des services et de l’interface Zinc.
- `tests/run_native.py` : tests sur des dossiers temporaires, sans toucher au vault personnel.

`make check` vérifie les types, les tests Rust, la création/édition/renommage/sauvegarde, Git local, les liens et le changement de vues. Les tests natifs du presse-papiers nécessitent une session macOS normale. `INSTANTNOTES_DATA_DIR` isole les préférences pour les tests ; `ZINC_HEADLESS=1` désactive la capture du presse-papiers.

Les raccourcis de texte suivent la [configuration macOS de Zed](https://github.com/zed-industries/zed/blob/main/assets/keymaps/default-macos.json). Les déplacements verticaux suivent les lignes visuelles, y compris avec le retour automatique à la ligne. Les modes Vim/Helix et les actions propres au code de Zed ne sont pas implémentés.

Les autres systèmes et l’envoi vers un dépôt Git distant réel ne sont pas validés par ces tests.

## Licence

MIT
