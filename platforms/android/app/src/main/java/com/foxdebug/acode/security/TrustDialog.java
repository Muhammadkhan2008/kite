package com.foxdebug.acode.security;

import android.app.Activity;
import android.app.AlertDialog;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;

/** Asks whether a server is the right one. Not for the main thread: it waits for the answer. */
public final class TrustDialog {

    private TrustDialog() {}

    /** @return true when the user trusts the server, false for everything else */
    public static boolean ask(Activity activity, String title, String message) throws InterruptedException {
        if (activity == null || activity.isFinishing()) return false;
        CompletableFuture<Boolean> answer = new CompletableFuture<>();
        activity.runOnUiThread(() -> {
            AlertDialog dialog = new AlertDialog.Builder(activity)
                .setTitle(title)
                .setMessage(message)
                .setNegativeButton("Cancel", (it, which) -> answer.complete(false))
                .setPositiveButton("Trust and connect", (it, which) -> answer.complete(true))
                .setOnDismissListener(it -> answer.complete(false))
                .create();
            // Nobody waits for the answer any more once the connection is cancelled.
            answer.whenComplete((yes, error) -> activity.runOnUiThread(dialog::dismiss));
            dialog.show();
        });
        try {
            return answer.get();
        } catch (ExecutionException error) {
            return false;
        } catch (InterruptedException error) {
            answer.complete(false);
            throw error;
        }
    }
}
