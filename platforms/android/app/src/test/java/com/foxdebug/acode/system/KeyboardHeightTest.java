package com.foxdebug.acode.system;

import static org.junit.Assert.assertEquals;

import android.app.Application;
import android.graphics.Insets;
import android.view.View;
import android.view.WindowInsets;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

/** Android 10 and older: the keyboard has no inset of its own there. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 29, application = Application.class)
public class KeyboardHeightTest {

  private static final int NAVIGATION_BAR = 126;

  @Test
  public void isTheHeightOfTheOpenKeyboard() {
    assertEquals(731, KeyboardHeight.of(windowWith(insets(731))));
  }

  @Test
  public void isZeroWhileOnlyTheNavigationBarIsThere() {
    assertEquals(0, KeyboardHeight.of(windowWith(insets(NAVIGATION_BAR))));
  }

  @Test
  public void isZeroBeforeTheWindowIsShown() {
    assertEquals(0, KeyboardHeight.of(windowWith(null)));
  }

  private static WindowInsets insets(int bottom) {
    return new WindowInsets.Builder()
      .setStableInsets(Insets.of(0, 0, 0, NAVIGATION_BAR))
      .setSystemWindowInsets(Insets.of(0, 0, 0, bottom))
      .build();
  }

  private static View windowWith(WindowInsets insets) {
    return new View(RuntimeEnvironment.getApplication()) {
      @Override
      public WindowInsets getRootWindowInsets() {
        return insets;
      }
    };
  }
}
