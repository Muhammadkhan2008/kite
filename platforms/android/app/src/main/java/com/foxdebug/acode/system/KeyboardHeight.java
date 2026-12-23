package com.foxdebug.acode.system;

import android.view.View;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

/** The space the on-screen keyboard takes, asked in the way every Android version allows. */
final class KeyboardHeight {

  private KeyboardHeight() {}

  /** @return pixels, 0 while the keyboard is closed or floats. Call it on the UI thread. */
  static int of(View view) {
    WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(view);
    if (insets == null) return 0;
    return insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
  }
}
