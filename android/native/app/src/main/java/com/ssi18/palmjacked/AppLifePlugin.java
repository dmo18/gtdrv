package com.ssi18.palmjacked;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Tells the game whether Android made its screen again (src/core/resumenote.js).
 * Android can throw the activity away mid-game (a wallpaper color change, the
 * app's memory taken while it waits in the background) and build it again with
 * a new WebView: the page loads from nothing. When that happened to a screen
 * the player had seen, the game carries on from its saved place, paused,
 * instead of showing the title. An ordinary launch answers false.
 */
@CapacitorPlugin(name = "AppLife")
public class AppLifePlugin extends Plugin {

    // Set by MainActivity.onCreate for each new screen, read once by the page it loads:
    // a later reload of the same screen (travel between regions) is an ordinary start.
    private static boolean remade;

    static void setRemade(boolean value) {
        remade = value;
    }

    @PluginMethod
    public void launch(PluginCall call) {
        JSObject out = new JSObject();
        out.put("remade", remade);
        remade = false;
        call.resolve(out);
    }
}
