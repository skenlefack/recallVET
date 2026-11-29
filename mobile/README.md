# RecallVET Mobile

Application Flutter (Android / iOS) de RecallVET. Elle consomme l'API `https://api.recallvet.com/api` (voir `lib/config/api_config.dart`).

## Développement

```bash
flutter pub get
flutter run
```

## Release Android (Play Store)

La build release est signée avec une clé de production. Sans `android/key.properties`, Gradle signe avec la clé de debug (utile pour tester `flutter run --release`, mais **refusé par le Play Store**).

1. Générer la clé (une seule fois, à conserver précieusement hors du dépôt : sa perte empêche toute mise à jour de l'app) :

   ```bash
   keytool -genkey -v -keystore ~/recallvet-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload
   ```

2. Créer `android/key.properties` (ignoré par git) :

   ```properties
   storePassword=<mot de passe du keystore>
   keyPassword=<mot de passe de la clé>
   keyAlias=upload
   storeFile=C:/Users/<vous>/recallvet-upload.jks
   ```

3. Construire le bundle :

   ```bash
   flutter build appbundle --release
   ```

   Le fichier est produit dans `build/app/outputs/bundle/release/app-release.aab`.

## Notifications push (Firebase)

Sans configuration Firebase, l'application fonctionne normalement mais ne reçoit pas de push.

1. Dans la console Firebase, créer un projet et y ajouter l'app Android `com.recallvet.app` (et l'app iOS si besoin).
2. Télécharger `google-services.json` dans `android/app/` et `GoogleService-Info.plist` dans `ios/Runner/` (ne pas les committer s'il s'agit d'un dépôt public).
3. Côté serveur, créer un compte de service (Paramètres du projet → Comptes de service → Générer une clé privée) et mettre le JSON, sur une ligne, dans `FIREBASE_SERVICE_ACCOUNT` du `.env`.

Au login, l'app enregistre le jeton de l'appareil (`POST /v1/notifications/device-token`) et le retire à la déconnexion.
