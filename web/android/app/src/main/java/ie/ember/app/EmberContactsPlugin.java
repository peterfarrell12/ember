package ie.ember.app;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Lets a coach pick one contact as a lead in Sales. It opens the system's own picker of a phone number, which
 * runs outside Ember: Android hands back only the number the person chose, with its contact's name, so Ember
 * asks for no permission to read contacts and reads nothing else. Nothing is kept here. The JavaScript side is
 * web/src/app/contacts.js.
 */
@CapacitorPlugin(name = "EmberContacts")
public class EmberContactsPlugin extends Plugin {

    @PluginMethod
    public void pick(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI);
        try {
            startActivityForResult(call, intent, "picked");
        } catch (Exception e) {
            call.resolve(new JSObject());
        }
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        JSObject out = new JSObject();
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (call == null) return;
        if (uri == null) {
            call.resolve(out);
            return;
        }
        String[] cols = {
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER
        };
        try (Cursor c = getContext().getContentResolver().query(uri, cols, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                out.put("name", c.getString(0) == null ? "" : c.getString(0));
                JSArray phones = new JSArray();
                if (c.getString(1) != null) phones.put(c.getString(1));
                out.put("phones", phones);
                out.put("emails", new JSArray());
            }
        } catch (Exception e) {
            // nothing readable: nothing is filled in
        }
        call.resolve(out);
    }
}
