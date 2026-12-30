package com.lingdu.reader;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        normalizeIncomingSendIntent(getIntent());
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        normalizeIncomingSendIntent(intent);
        super.onNewIntent(intent);
    }

    /**
     * When WeChat / QQ shares a document via ACTION_SEND (EXTRA_STREAM),
     * normalize it into ACTION_VIEW with data URI so Capacitor's App plugin
     * emits appUrlOpen / getLaunchUrl seamlessly.
     */
    private void normalizeIncomingSendIntent(Intent intent) {
        if (intent == null) return;
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            Uri streamUri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (streamUri != null) {
                intent.setAction(Intent.ACTION_VIEW);
                intent.setData(streamUri);
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            }
        }
    }
}
