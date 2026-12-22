package com.foxdebug.acode.file;

import androidx.documentfile.provider.DocumentFile;
import java.io.File;
import java.nio.file.Files;

/**
 * When a file was last written, in milliseconds. File.lastModified() cuts it
 * to whole seconds on older Android versions, so two changes within a second
 * looked like one.
 */
public final class ModifiedTime {

  private ModifiedTime() {}

  public static long of(File file) {
    try {
      return Files.getLastModifiedTime(file.toPath()).toMillis();
    } catch (Exception error) {
      return file.lastModified();
    }
  }

  public static long of(DocumentFile file) {
    return "file".equals(file.getUri().getScheme())
      ? of(new File(file.getUri().getPath()))
      : file.lastModified();
  }
}
