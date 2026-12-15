# Keep @JavascriptInterface bridge methods
-keepclassmembers class com.labhabrowser.app.AndroidLabhaBridge {
    @android.webkit.JavascriptInterface <methods>;
}
