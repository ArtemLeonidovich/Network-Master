-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class com.artemleonidovych.networkmaster.NetworkBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface
-keepattributes *Annotation*

# Keep native JNI bindings for tun2socks (gVisor) and tor-android
-keep class engine.** { *; }
-keep class go.** { *; }
-keep class org.torproject.** { *; }
-keep class net.freehaven.tor.** { *; }
-dontwarn engine.**
-dontwarn go.**
-dontwarn org.torproject.**
-dontwarn net.freehaven.tor.**
