# Keep WebView JavaScript interfaces if added in the future
-keepattributes *Annotation*
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
