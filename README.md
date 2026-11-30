# Ministère Christ Roi

Application web statique en français pour le Ministère Christ Roi, avec un verset biblique quotidien (Louis Segond 1910) et un calendrier qui suit la date locale. Le profil, les préférences et le carnet sont enregistrés dans le stockage local du navigateur.

À chaque ouverture, un écran aux couleurs du Ministère Christ Roi présente le logo et écrit « Bonjour » ou « Bonsoir », avec le prénom s’il est enregistré sur cet appareil. Le profil n’est pas demandé automatiquement.

## Publier l’application sur Render

Le site est en ligne à l’adresse [ministere-christ-roi.onrender.com](https://ministere-christ-roi.onrender.com). Render publie le dossier racine du dépôt GitHub depuis la branche `main`. Avec une source ajoutée par URL publique, les nouveaux commits doivent être déployés depuis le tableau de bord Render (**Manual Deploy → Deploy latest commit**). Pour automatiser les déploiements, connecte le fournisseur GitHub dans Render et crée le Blueprint décrit par `render.yaml`.

`file://` n’est pas un mode de publication valide : les service workers nécessitent HTTPS (ou `localhost` pour le développement).

Après le déploiement, ouvrir l’adresse publiée une première fois avec une connexion Internet et attendre l’installation du service worker. Cette visite met en cache l’application et ses contenus ; une première visite hors ligne n’est pas possible. Tester ensuite sur au moins un téléphone et un ordinateur : navigation, ouverture d’un verset, création d’une note, rechargement hors ligne et installation depuis le navigateur.

## Installer l’application

Une notification **Installer** apparaît depuis le haut de l’écran. Sur Chrome ou Edge, elle ouvre la fenêtre d’installation native lorsqu’elle est proposée. Sur iPhone ou iPad, ouvrir le site dans Safari, toucher **Partager**, puis **Sur l’écran d’accueil**. Sur Android, ouvrir le menu de Chrome puis choisir **Installer l’application** ou **Ajouter à l’écran d’accueil**. La notification affiche aussi ces étapes si le navigateur ne propose pas l’installation native.

## Mettre à jour une version publiée

Après chaque modification des fichiers de l’application ou des contenus, incrémenter la version dans `CACHE_NAME` de `sw.js` (par exemple `ministere-christ-roi-v1` vers `ministere-christ-roi-v2`) et publier **tous** les fichiers ensemble. Le service worker met en cache les ressources de l’application à l’installation et supprime les anciennes versions de son cache lorsqu’il s’active.

## Données et fonctionnement hors ligne

- Les notes, le profil et les préférences restent dans le stockage local de ce navigateur et de cet appareil. Ils ne sont ni synchronisés ni sauvegardés automatiquement ; effacer les données du navigateur les supprime.
- L’application contient 365 versets distincts de la Louis Segond 1910, un par jour, plus un verset dédié au 29 février. Le texte de la traduction est dans le domaine public. Source des données : [free-bible-translations](https://github.com/dfoerder/free-bible-translations), dossier `fra/lsg1910`.
- Les polices Google sont facultatives et ne sont chargées que lorsque l’app est en ligne ; leur absence ne bloque aucune vue.
- L’application reste utilisable après la première visite en ligne, tant que le navigateur conserve son cache et ses données locales.

## Vérification rapide des scripts

Avec Node.js installé, depuis ce dossier :

```powershell
node --check .\app.js
node --check .\advent-data.js
node --check .\season-data.js
node --check .\daily-verses.js
node --check .\sw.js
```
