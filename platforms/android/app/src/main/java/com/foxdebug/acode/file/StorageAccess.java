package com.foxdebug.acode.file;

import android.Manifest;
import android.os.Build;
import android.os.Environment;
import com.foxdebug.acode.runtime.Host;

/** Whether Android lets Kite use the phone's shared storage. */
final class StorageAccess {

    private StorageAccess() {}

    static boolean canRead(Host host) {
        return allows(Build.VERSION.SDK_INT, allFiles(), host.hasPermission(Manifest.permission.READ_EXTERNAL_STORAGE));
    }

    /** Android 13 and later refuse a file themselves; there is nothing to ask for. */
    static boolean canWrite(Host host) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            || allows(Build.VERSION.SDK_INT, allFiles(), host.hasPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE));
    }

    /** From Android 13 on the old permission is never granted: only "All files access" counts. */
    static boolean allows(int sdk, boolean allFiles, boolean oldPermission) {
        return allFiles || (sdk < Build.VERSION_CODES.TIRAMISU && oldPermission);
    }

    private static boolean allFiles() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && Environment.isExternalStorageManager();
    }
}
