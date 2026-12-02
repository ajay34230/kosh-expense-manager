# The web UI calls these Java methods by name through window.Device, so R8 must not rename them.
-keepclassmembers class in.kosh.book.Home$Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface
