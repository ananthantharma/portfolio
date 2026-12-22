# kotlinx.serialization
-keepattributes *Annotation*, InnerClasses
-keepclassmembers class org.ananthan.notes.** { *** Companion; }
-keepclasseswithmembers class org.ananthan.notes.** { kotlinx.serialization.KSerializer serializer(...); }
-keep,includedescriptorclasses class org.ananthan.notes.**$$serializer { *; }
-dontwarn org.slf4j.**
