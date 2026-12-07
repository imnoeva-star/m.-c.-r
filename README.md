# Ministère Christ Roi

Application pour le Ministère Christ Roi : le site reste installable comme PWA et peut aussi être compilé en application Android native avec Capacitor. La page d’accueil présente le verset biblique complet du jour (Louis Segond 1910), une explication, un conseil, une action concrète et une prière distincts, puis une piste de réflexion. L’onglet Conseils se concentre sur le thème du jour et des pistes pratiques liées au passage, sans répéter la méditation ni la prière. Le profil, les préférences et les notes sont enregistrés dans le stockage local de l’appareil.

À chaque ouverture, un écran aux couleurs du Ministère Christ Roi présente le logo et le même accueil « Bonjour » ou « Bonsoir » que l’en-tête, avec le prénom correctement formaté s’il est enregistré sur cet appareil. Le profil n’est pas demandé automatiquement.

## Publier l’application sur Render

Le site est en ligne à l’adresse [ministere-christ-roi.onrender.com](https://ministere-christ-roi.onrender.com). Le Blueprint `render.yaml` construit le site avec Vite et publie le dossier `dist` depuis la branche `main`. Avec une source ajoutée par URL publique, les nouveaux commits doivent être déployés depuis le tableau de bord Render (**Manual Deploy → Deploy latest commit**). Pour automatiser les déploiements, connecte le fournisseur GitHub dans Render et crée le Blueprint décrit par `render.yaml`.

`file://` n’est pas un mode de publication valide : les service workers nécessitent HTTPS (ou `localhost` pour le développement).

Après le déploiement, ouvrir l’adresse publiée une première fois avec une connexion Internet et attendre l’installation du service worker. Cette visite met en cache l’application et ses contenus ; une première visite hors ligne n’est pas possible. Tester ensuite sur au moins un téléphone et un ordinateur : affichage du verset quotidien, navigation, création d’une note, rechargement hors ligne et installation depuis le navigateur.

## Installer l’application

Après l’écran d’accueil, une bannière discrète descend du haut. Sur Android, **Installer** ouvre directement la confirmation native `beforeinstallprompt`; aucun guide ne remplace cette invite. Si le navigateur ne fournit pas l’invite, la bannière l’indique sans afficher de marche à suivre. Sur iPhone/iPad, l’aide accessible depuis le profil explique **Partager → Sur l’écran d’accueil** dans Safari. Sur les autres navigateurs, le menu d’installation reste expliqué dans l’aide. L’installation détectée masque les propositions; fermer la bannière ou confirmer l’installation la met en pause pendant sept jours.

Le manifeste source est `public/manifest.json` et est publié à l’URL racine `/manifest.json`, avec un type MIME JSON et des chemins absolus pour `start_url`, `scope` et les icônes.

## Construire l’application Android

L’application native réutilise l’interface et les contenus hors ligne du site. À sa première ouverture, elle demande l’autorisation d’envoyer des notifications; si elle est accordée, un rappel quotidien est programmé à 8 h. L’heure peut ensuite être modifiée ou le rappel désactivé dans l’application. La notification est locale : elle ne nécessite ni serveur ni connexion Internet. Android peut ajuster son heure de livraison en fonction de l’économie d’énergie.

Pour générer le projet Android une première fois, avec Node.js 24 et Android Studio/SDK installés :

```powershell
npm ci
npm run cap:sync
npx cap open android
```

Dans Android Studio, tester sur un appareil ou émulateur, puis générer un Android App Bundle (`.aab`) signé pour Google Play. L’identifiant `com.ministerechristroi.app` configuré dans `capacitor.config.json` est provisoire : le confirmer avant la première publication. La publication sur Google Play nécessite aussi un compte Play Console et une clé de signature conservée en lieu sûr, jamais dans le dépôt.

## Mettre à jour une version publiée

Après chaque modification des fichiers de l’application ou des contenus, incrémenter la version dans `CACHE_NAME` de `sw.js` (par exemple `ministere-christ-roi-v1` vers `ministere-christ-roi-v2`) et publier **tous** les fichiers ensemble. Le service worker met en cache les ressources de l’application à l’installation et supprime les anciennes versions de son cache lorsqu’il s’active.

## Données et fonctionnement hors ligne

- Les notes, le profil et les préférences restent dans le stockage local de ce navigateur et de cet appareil. Ils ne sont ni synchronisés ni sauvegardés automatiquement ; effacer les données du navigateur les supprime.
- L’application contient 365 versets distincts de la Louis Segond 1910, chacun associé à sa propre explication et à son conseil, plus un contenu dédié au 29 février. L’action du jour complète le conseil sans le répéter ; la prière s’appuie sur le thème du passage. Les pistes complémentaires sont reliées à la référence et au thème du jour, avec un filtre par catégorie. Le texte de la traduction est dans le domaine public. Source des données : [free-bible-translations](https://github.com/dfoerder/free-bible-translations), dossier `fra/lsg1910`.
- Depuis la page du verset, **Créer une carte** produit sur l’appareil un aperçu PNG haute résolution (1080 × 1440), avec le logo et une typographie adaptée au partage. Le partage utilise la même image que l’aperçu; sur iPhone, le bouton de téléchargement ouvre la feuille de partage pour permettre de l’enregistrer dans Photos.
- Les polices Google sont facultatives et ne sont chargées que lorsque l’app est en ligne ; leur absence ne bloque aucune vue.
- Après une première visite en ligne et l’installation du service worker, les pages, les versets, le logo et les fonctions principales restent disponibles sans forfait Internet, tant que le navigateur conserve son cache et ses données locales. Si le logo JPEG ne se charge pas, l’application utilise l’icône PNG locale mise en cache.
- La lecture du verset utilise la synthèse vocale de l’appareil. Pour écouter hors connexion, une voix française doit être installée sur l’appareil ; selon le système, son téléchargement initial peut nécessiter Internet.
- Le rappel du matin est disponible dans la version Android native. La version web/PWA ne peut pas garantir une notification quotidienne lorsque le navigateur est fermé.

## Vérification rapide des scripts

Avec Node.js installé, depuis ce dossier :

```powershell
node --check .\app.js
node --check .\daily-content.js
node --check .\daily-verses.js
node --check .\sw.js
```
