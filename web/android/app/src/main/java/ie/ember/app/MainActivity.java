package ie.ember.app;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(EmberSharePlugin.class);
        registerPlugin(EmberContactsPlugin.class);
        super.onCreate(savedInstanceState);
        // a share that opened the app; not one being replayed because the screen was turned or the app restored
        if (savedInstanceState == null) EmberSharePlugin.keep(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // a share that arrived while the app was already open
        EmberSharePlugin.keep(intent);
    }
}
