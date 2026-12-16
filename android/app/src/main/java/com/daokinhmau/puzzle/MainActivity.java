package com.daokinhmau.puzzle;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
      @Override
      public void handleOnBackPressed() {
        if (MainActivity.this.bridge != null && MainActivity.this.bridge.getWebView() != null) {
          MainActivity.this.bridge.getWebView().evaluateJavascript(
            "(function(){try{return !!(window.__glassIsleHandleBack&&window.__glassIsleHandleBack());}catch(e){return false;}})()",
            value -> {
              if (!"true".equals(value)) {
                runOnUiThread(() -> finish());
              }
            }
          );
        } else {
          finish();
        }
      }
    });
  }
}
