package com.foxdebug.acode.file;

import android.net.Uri;
import java.io.File;
import java.io.IOException;

/**
 * Where a file really is. A project can hold a link with a harmless name that
 * leads to the user's keys or to Kite's own files.
 */
public final class RealPlace {

  /** How Kite's Linux names what several hard links share, see init-sandbox.sh. */
  private static final String SHARED = ".l2s.";

  private RealPlace() {}

  /**
   * @param folderUrl the project, as a file:// address
   * @param fileUrl a file in it, which may not exist yet
   * @return its real path from there; it starts with ".." when it leads out
   * @throws IOException when a link on the way leads nowhere
   */
  public static String of(String folderUrl, String fileUrl) throws IOException {
    File folder = new File(pathOf(folderUrl));
    File file = new File(pathOf(fileUrl));
    for (File it = file; it != null && !it.equals(folder); it = it.getParentFile()) {
      // Writing to it would make the file it leads to.
      if (!it.exists() && FolderFiles.isLink(it)) {
        throw new IOException(it.getName() + " is a link to nothing");
      }
    }
    File real = file.getCanonicalFile();
    if (real.getName().startsWith(SHARED)) {
      real = new File(file.getParentFile().getCanonicalFile(), file.getName());
    }
    return folder.getCanonicalFile().toPath().relativize(real.toPath()).toString();
  }

  private static String pathOf(String url) throws IOException {
    Uri uri = Uri.parse(url);
    if (!"file".equals(uri.getScheme())) throw new IOException("Not a file: " + url);
    return uri.getPath();
  }
}
