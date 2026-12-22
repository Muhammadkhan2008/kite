package com.foxdebug.acode.file;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Replaces the content of a file without losing the old content when the new
 * one cannot be written: opening a file for writing empties it first, so on a
 * full phone a failed save used to leave an empty file behind.
 *
 * The file is written in place, which keeps its links, mode and watchers.
 */
public final class SafeWrite {

  /** There is no room for the new content. The file has its old content. */
  public static class NoSpaceException extends IOException {
    NoSpaceException(Throwable cause) {
      super("No space left on device", cause);
    }
  }

  /** A file, however it is reached. */
  public interface Target {
    /** Null when there is nothing to read. */
    InputStream read() throws IOException;

    /** Empties the file. */
    OutputStream write() throws IOException;
  }

  private SafeWrite() {}

  public static void replace(final File file, byte[] data) throws IOException {
    long growth = data.length - file.length();
    File place = file.exists() ? file : file.getAbsoluteFile().getParentFile();
    // A file system that does not tell its size reports 0 for both.
    if (growth > 0 && place != null && place.getTotalSpace() > 0) {
      if (growth > place.getUsableSpace()) throw new NoSpaceException(null);
    }
    replace(
      new Target() {
        @Override
        public InputStream read() throws IOException {
          return file.length() > 0 ? new FileInputStream(file) : null;
        }

        @Override
        public OutputStream write() throws IOException {
          return new FileOutputStream(file);
        }
      },
      data
    );
  }

  public static void replace(Target target, byte[] data) throws IOException {
    byte[] before = readAll(target);
    try {
      writeAll(target, data);
    } catch (IOException error) {
      if (before != null) {
        try {
          writeAll(target, before);
        } catch (IOException lost) {
          error.addSuppressed(lost);
        }
      }
      throw isFull(error) ? new NoSpaceException(error) : error;
    }
  }

  private static void writeAll(Target target, byte[] data) throws IOException {
    try (OutputStream out = target.write()) {
      if (out == null) throw new IOException("The file cannot be written");
      out.write(data);
      out.flush();
    }
  }

  /** The current content, or null when it cannot be read. */
  private static byte[] readAll(Target target) {
    try (InputStream in = target.read()) {
      if (in == null) return null;
      ByteArrayOutputStream all = new ByteArrayOutputStream();
      byte[] part = new byte[64 * 1024];
      int size;
      while ((size = in.read(part)) != -1) all.write(part, 0, size);
      return all.toByteArray();
    } catch (IOException | RuntimeException error) {
      return null;
    }
  }

  private static boolean isFull(Throwable error) {
    for (Throwable it = error; it != null; it = it.getCause()) {
      String message = String.valueOf(it.getMessage());
      if (message.contains("ENOSPC") || message.contains("No space left")) {
        return true;
      }
    }
    return false;
  }
}
