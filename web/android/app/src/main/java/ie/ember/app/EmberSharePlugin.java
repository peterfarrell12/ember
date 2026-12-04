package ie.ember.app;

import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * What another app shared to Ember: a link or some words (a recipe page from a browser's share sheet).
 * MainActivity hands the share here; the web app asks for it when it opens and each time it comes forward
 * (sharedTake in web/src/app/native.js), and it is forgotten once taken. Nothing is stored or sent from here.
 */
@CapacitorPlugin(name = "EmberShare")
public class EmberSharePlugin extends Plugin {

    private static final int MAX_CHARS = 12000;
    private static String text = "";
    private static String title = "";

    static synchronized void keep(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        // opened again from the recent apps list: the same share must not be read twice
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        String type = intent.getType();
        if (type == null || !type.startsWith("text/")) return;
        CharSequence shared = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (shared == null || shared.length() == 0) return;
        String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        text = clip(shared.toString());
        title = subject == null ? "" : clip(subject);
    }

    private static String clip(String s) {
        return s.length() > MAX_CHARS ? s.substring(0, MAX_CHARS) : s;
    }

    @PluginMethod
    public void take(PluginCall call) {
        JSObject out = new JSObject();
        synchronized (EmberSharePlugin.class) {
            out.put("text", text);
            out.put("title", title);
            text = "";
            title = "";
        }
        call.resolve(out);
    }
}
