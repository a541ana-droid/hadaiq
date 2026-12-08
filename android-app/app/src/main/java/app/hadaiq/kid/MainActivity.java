package app.hadaiq.kid;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Lightweight, RTL-friendly fullscreen WebView host for Hadaiq Kid OS.
 * Locks navigation to the configured Hadaiq origin and supports offline cache fallback.
 */
public class MainActivity extends Activity {

    private static final int WARM_DARK_BG = Color.parseColor("#17120F");
    private static final int WARM_TEXT_PRIMARY = Color.parseColor("#F5EFE6");
    private static final int WARM_TEXT_SECONDARY = Color.parseColor("#C7B9A5");
    private static final int WARM_ACCENT = Color.parseColor("#5B8A5E");

    private WebView webView;
    private LinearLayout offlineOverlay;
    private Uri allowedBaseUri;
    private boolean mainFrameError;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        allowedBaseUri = Uri.parse(BuildConfig.HADAIQ_BASE_URL);

        FrameLayout root = new FrameLayout(this);
        root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        root.setBackgroundColor(WARM_DARK_BG);

        webView = new WebView(this);
        webView.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        webView.setBackgroundColor(WARM_DARK_BG);
        configureWebView(webView);

        offlineOverlay = createOfflineOverlay();
        offlineOverlay.setVisibility(View.GONE);

        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));
        root.addView(offlineOverlay, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));

        setContentView(root);
        applyImmersiveMode();

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(BuildConfig.HADAIQ_BASE_URL);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView(WebView view) {
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        updateCacheMode(settings);

        view.setWebChromeClient(new WebChromeClient());
        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                if (request == null) {
                    return true;
                }
                Uri target = request.getUrl();
                // Keep navigation strictly locked to the configured Hadaiq origin.
                return !isAllowedOrigin(target);
            }

            @Override
            public void onPageStarted(WebView v, String url, Bitmap favicon) {
                super.onPageStarted(v, url, favicon);
                mainFrameError = false;
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                super.onPageFinished(v, url);
                if (!mainFrameError && offlineOverlay.getVisibility() == View.VISIBLE
                        && url != null && isAllowedOrigin(Uri.parse(url))) {
                    offlineOverlay.setVisibility(View.GONE);
                }
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(v, request, error);
                if (request != null && request.isForMainFrame()) {
                    mainFrameError = true;
                    offlineOverlay.setVisibility(View.VISIBLE);
                }
            }
        });
    }

    private LinearLayout createOfflineOverlay() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        layout.setBackgroundColor(WARM_DARK_BG);
        int pad = dpToPx(24);
        layout.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText(R.string.offline_title);
        title.setTextColor(WARM_TEXT_PRIMARY);
        title.setTextSize(22f);
        title.setGravity(Gravity.CENTER);

        TextView hint = new TextView(this);
        hint.setText(R.string.offline_hint);
        hint.setTextColor(WARM_TEXT_SECONDARY);
        hint.setTextSize(15f);
        hint.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams hintParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        hintParams.topMargin = dpToPx(8);
        hintParams.bottomMargin = dpToPx(20);

        Button retry = new Button(this);
        retry.setText(R.string.offline_retry);
        retry.setTextColor(WARM_TEXT_PRIMARY);
        retry.setBackgroundColor(WARM_ACCENT);
        int btnPadH = dpToPx(24);
        int btnPadV = dpToPx(12);
        retry.setPadding(btnPadH, btnPadV, btnPadH, btnPadV);
        retry.setOnClickListener(v -> {
            mainFrameError = false;
            offlineOverlay.setVisibility(View.GONE);
            updateCacheMode(webView.getSettings());
            if (webView.getUrl() != null && isAllowedOrigin(Uri.parse(webView.getUrl()))) {
                webView.reload();
            } else {
                webView.loadUrl(BuildConfig.HADAIQ_BASE_URL);
            }
        });

        layout.addView(title);
        layout.addView(hint, hintParams);
        layout.addView(retry);
        return layout;
    }

    private void updateCacheMode(WebSettings settings) {
        if (isNetworkAvailable()) {
            settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        } else {
            settings.setCacheMode(WebSettings.LOAD_CACHE_ELSE_NETWORK);
        }
    }

    private boolean isNetworkAvailable() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) {
            return false;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Network network = cm.getActiveNetwork();
            if (network == null) {
                return false;
            }
            NetworkCapabilities caps = cm.getNetworkCapabilities(network);
            return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } else {
            @SuppressWarnings("deprecation")
            NetworkInfo info = cm.getActiveNetworkInfo();
            return info != null && info.isConnected();
        }
    }

    private boolean isAllowedOrigin(Uri target) {
        if (target == null || allowedBaseUri == null) {
            return false;
        }
        String allowedScheme = allowedBaseUri.getScheme();
        String allowedHost = allowedBaseUri.getHost();
        String targetScheme = target.getScheme();
        String targetHost = target.getHost();
        if (allowedScheme == null || allowedHost == null || targetScheme == null || targetHost == null) {
            return false;
        }
        if (allowedHost.isEmpty() || targetHost.isEmpty()) {
            return false;
        }
        if (!"https".equalsIgnoreCase(targetScheme)) {
            if (!BuildConfig.DEBUG || !"http".equalsIgnoreCase(targetScheme)) {
                return false;
            }
        }
        if (!allowedScheme.equalsIgnoreCase(targetScheme)) {
            return false;
        }
        if (target.getUserInfo() != null || target.getEncodedUserInfo() != null) {
            return false;
        }
        String authority = target.getAuthority();
        String rawAuthority = target.getEncodedAuthority();
        if (authority == null || rawAuthority == null || rawAuthority.isEmpty()) {
            return false;
        }
        if (containsUnsafeAuthorityChar(rawAuthority) || containsUnsafeAuthorityChar(authority)) {
            return false;
        }
        String rawUri = target.toString();
        int schemeEnd = rawUri.indexOf("://");
        if (schemeEnd <= 0) {
            return false;
        }
        int authorityEnd = rawUri.length();
        for (int i = schemeEnd + 3; i < rawUri.length(); i++) {
            char c = rawUri.charAt(i);
            if (c == '/' || c == '?' || c == '#') {
                authorityEnd = i;
                break;
            }
        }
        for (int i = 0; i < authorityEnd; i++) {
            if (rawUri.charAt(i) == '\\') {
                return false;
            }
        }
        if (!targetHost.contains(":")) {
            int rawPort = target.getPort();
            String expectedAuthority = rawPort == -1 ? targetHost : targetHost + ":" + rawPort;
            if (!expectedAuthority.equalsIgnoreCase(rawAuthority)) {
                return false;
            }
        }
        if (!targetHost.equalsIgnoreCase(allowedHost)) {
            return false;
        }
        int allowedPort = effectivePort(allowedBaseUri);
        int targetPort = effectivePort(target);
        return allowedPort > 0 && allowedPort <= 65535 && allowedPort == targetPort;
    }

    private static boolean containsUnsafeAuthorityChar(String value) {
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == '@' || c == '\\' || Character.isWhitespace(c)) {
                return true;
            }
        }
        return false;
    }

    private static int effectivePort(Uri uri) {
        int port = uri.getPort();
        if (port != -1) {
            return port;
        }
        String scheme = uri.getScheme();
        if ("https".equalsIgnoreCase(scheme)) {
            return 443;
        }
        if ("http".equalsIgnoreCase(scheme)) {
            return 80;
        }
        return -1;
    }

    private void applyImmersiveMode() {
        View decorView = getWindow().getDecorView();
        decorView.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(
                        WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                );
            }
        } else {
            @SuppressWarnings("deprecation")
            int flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
            decorView.setSystemUiVisibility(flags);
        }
    }

    private int dpToPx(int dp) {
        float density = getResources().getDisplayMetrics().density;
        return Math.round(dp * density);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersiveMode();
        }
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            updateCacheMode(webView.getSettings());
            webView.onResume();
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
