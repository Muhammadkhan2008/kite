package com.foxdebug.acode.runtime;

import android.os.Looper;
import java.time.Duration;
import org.junit.rules.ExternalResource;
import org.robolectric.Shadows;

/** Gives a closed page its time to end, which passes by itself on a phone. */
public class ClosedPages extends ExternalResource {

    @Override
    protected void after() {
        Shadows.shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(4));
    }
}
