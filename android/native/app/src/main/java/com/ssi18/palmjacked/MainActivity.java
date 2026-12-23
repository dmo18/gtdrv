package com.ssi18.palmjacked;

import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

/**
 * Hosts the bundled game. Full screen (immersive), screen kept on, and the
 * Back button pauses the game instead of closing the app.
 */
public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // SHARE and SAVE for photos and clips (the WebView has neither): src/ui/fileout.js.
        registerPlugin(ClipFilesPlugin.class);
        registerPlugin(PlayGamesSavesPlugin.class); // cloud saves: src/systems/cloudsave.js
        // Made again after the player saw the game (a theme or wallpaper color change, memory
        // taken in the background): the page carries on from its saved place, not the title
        // (src/core/resumenote.js). A screen thrown away at launch, never shown, does not count.
        registerPlugin(AppLifePlugin.class);
        shown = savedInstanceState != null && savedInstanceState.getBoolean(STATE_SHOWN, false);
        AppLifePlugin.setRemade(shown);
        // Optional rewarded videos: only in a build made with test ads (docs/ADS.md).
        if (AdsModule.plugin() != null) registerPlugin(AdsModule.plugin());
        super.onCreate(savedInstanceState);
        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {
            // Draw under the camera cut-out, like a full screen game should.
            window.getAttributes().layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        hideSystemBars();

        // Back: ask the game. It answers "paused" when it just paused a running
        // game, and "leave" when the app should go to the background.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                final WebView web = getBridge() != null ? getBridge().getWebView() : null;
                if (web == null) {
                    moveTaskToBack(true);
                    return;
                }
                web.evaluateJavascript(
                    "(function(){try{return window.__rwBack?window.__rwBack():'leave';}catch(e){return 'leave';}})()",
                    value -> {
                        if (value == null || !value.contains("paused")) moveTaskToBack(true);
                    });
            }
        });
    }

    // Whether the player ever saw this screen: kept in the state Android hands to the
    // screen it makes in this one's place.
    private static final String STATE_SHOWN = "palmjacked.shown";
    private boolean shown;

    @Override
    public void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        outState.putBoolean(STATE_SHOWN, shown);
    }

    // The WebView keeps reporting "visible" when the app goes to the
    // background (Play Lab, Android 15), so the game's own save on
    // visibilitychange never runs and a later system kill lost progress.
    // Tell the game the page is being hidden: it saves on pagehide.
    @Override
    public void onPause() {
        final WebView web = getBridge() != null ? getBridge().getWebView() : null;
        if (web != null) {
            web.evaluateJavascript("(function(){try{dispatchEvent(new Event('pagehide'));}catch(e){}})()", null);
        }
        super.onPause();
    }

    // Android can throw the activity away and make it again right at launch,
    // before its window was ever attached (Play Lab, Android 13 large: three
    // runs of three). Capacitor only destroys the WebView when the window is
    // detached, so that first WebView was never destroyed: a second, unseen
    // copy of the game kept running with no size, taking CPU and memory from
    // the one on screen. Destroy it here when no detach will follow.
    private boolean detached;

    @Override
    public void onDetachedFromWindow() {
        detached = true;
        super.onDetachedFromWindow();
    }

    @Override
    public void onDestroy() {
        final WebView web = getBridge() != null ? getBridge().getWebView() : null;
        final boolean detachFollows = web != null && web.isAttachedToWindow();
        super.onDestroy();
        if (web != null && !detached && !detachFollows) {
            web.removeAllViews();
            web.destroy();
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            shown = true;
            hideSystemBars();
        }
    }

    private void hideSystemBars() {
        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        View decor = window.getDecorView();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
        controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        controller.hide(WindowInsetsCompat.Type.systemBars());
    }
}
