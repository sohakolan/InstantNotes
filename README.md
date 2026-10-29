<p align="center">
  <img src="static/logo.png" width="96" height="96" alt="InstantNotes" />
</p>

# InstantNotes

Des notes Markdown et un historique du presse-papiers, accessibles au clavier dans un panneau discret sur macOS.

## Installation

Pour les Mac Apple Silicon, avec Homebrew :

```sh
brew install --cask sohakolan/instantnotes/instant-notes
```

Pour mettre à jour :

```sh
brew update
brew upgrade --cask instant-notes
```

Le fichier DMG est aussi disponible dans les [releases](https://github.com/sohakolan/InstantNotes/releases).
L’application utilise une signature locale et n’est pas notarisée par Apple. Le cask gère la mise en quarantaine lors de l’installation.

## Utilisation

Au premier lancement, choisis le dossier dans lequel enregistrer tes notes. InstantNotes reste accessible depuis la barre de menus.

Dans ce projet, **Meta** désigne la combinaison **Ctrl + Cmd + Option**. Les raccourcis sont personnalisables dans les réglages.

| Raccourci | Action |
| --- | --- |
| Meta + J | Ouvrir le panneau et cibler les notes |
| Meta + C | Ouvrir le panneau et cibler le presse-papiers |
| Meta + Maj + J | Créer une note et l’ouvrir |
| Cmd + P | Rechercher ou créer une note |
| Flèches | Parcourir les copies lorsque le presse-papiers a le focus |
| Espace | Recopier l’élément sélectionné |
| Échap | Fermer le panneau |

Passer de Meta + J à Meta + C déplace le focus. Répéter le raccourci de la zone active ferme le panneau. Depuis une autre application, le raccourci ramène InstantNotes au premier plan.

### Notes

Les notes sont de simples fichiers `.md`, compatibles avec Obsidian et les autres éditeurs Markdown. Les modifications sont enregistrées automatiquement. L’organisateur permet de créer des dossiers, déplacer et supprimer des notes.

Un historique Git local et l’envoi vers un dépôt distant sont disponibles dans les réglages, ainsi que le thème, la police et la largeur du panneau.

### Presse-papiers

L’historique conserve les textes, les liens et les images PNG/TIFF, avec un aperçu et l’application détectée. Clique sur un élément, ou utilise les flèches puis Espace, pour le recopier. Colle ensuite avec Cmd + V dans l’application souhaitée.

La recherche, la pause et l’effacement sont accessibles dans l’en-tête. Une corbeille apparaît au survol ou au focus pour supprimer un seul élément.

L’historique n’a pas de limite de nombre et reste en mémoire pendant la session. Il disparaît à la fermeture de l’application et n’est ni écrit sur disque ni envoyé dans Git. Sa consommation mémoire augmente avec les copies.

Les contenus marqués confidentiels ou temporaires sont ignorés. Les données sensibles sans ce marquage peuvent être capturées. Les textes sont limités à 256 Kio et les images à 8 Mio et 8192 pixels par côté. Les fichiers Finder et le texte enrichi ne sont pas conservés comme tels. La capture s’effectue toutes les 600 ms ; les copies très rapprochées peuvent être manquées. L’application source est identifiée par le marqueur du presse-papiers lorsqu’il est fourni, sinon estimée à partir de l’application au premier plan. Son icône native est récupérée depuis macOS et partagée en cache.

L’interface ne charge que les cartes proches de la zone visible, avec des aperçus réduits. Les originaux restent disponibles pour la recopie. La capture travaille en arrière-plan, se suspend pendant la pause et ne rafraîchit pas les fenêtres masquées.

## Développement

Prérequis : macOS, les outils de ligne de commande Xcode, Node.js, npm et Rust.

```sh
npm ci
make dev
```

| Commande | Action |
| --- | --- |
| `make dev` | Compiler et lancer avec rechargement automatique |
| `make check` | Vérifier Svelte et TypeScript, lancer les tests JavaScript et Rust |
| `make build` | Produire l’application macOS et le DMG |
| `make run` | Compiler puis ouvrir l’application compilée |

Les livrables se trouvent dans `src-tauri/target/release/bundle`. Quitte l’instance déjà ouverte avant `make run`.

L’interface utilise Svelte et CodeMirror ; l’intégration macOS, les fichiers et Git reposent sur Tauri et Rust.

## Licence

MIT
