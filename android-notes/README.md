# Ananthan Notes (Android)

Native Android app for the notes on ananthan.org: browse notebooks, read pages offline,
search, write new notes and edit simple pages. Kotlin + Jetpack Compose.

## Build

Needs JDK 17+ and the Android SDK (platform `android-37.1`, build-tools 36+).

```bash
echo "sdk.dir=/path/to/android-sdk" > local.properties
./gradlew testDebugUnitTest   # unit tests
./gradlew assembleRelease     # app/build/outputs/apk/release/app-release.apk
```
