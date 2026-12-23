package com.foxdebug.acode.file;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Copies and deletes folders of the phone. A link is an entry of its own here:
 * Kite's Linux is full of them, some lead back to their own folder, and some
 * lead to a place that only Linux knows.
 */
class FolderFiles {

  static boolean isLink(File file) {
    return Files.isSymbolicLink(file.toPath());
  }

  /** Also true for a link to nothing. */
  static boolean isThere(File file) {
    return file.exists() || isLink(file);
  }

  static void delete(File file) throws IOException {
    // What a link points to may be the only copy the user has.
    if (file.isDirectory() && !isLink(file)) {
      // Go, for one, keeps its modules write-protected.
      if (!file.canWrite()) file.setWritable(true);
      File[] entries = file.listFiles();
      if (entries != null) {
        for (File entry : entries) delete(entry);
      }
    }
    if (!file.delete()) throw new IOException("could not delete: " + file.getName());
  }

  /** When it fails, for example on a full phone, no half copy is left. */
  void copy(File from, File to) throws IOException {
    boolean isNew = !isThere(to);
    try {
      copy(from, to, from.toPath(), false);
    } catch (IOException error) {
      if (isNew && isThere(to)) delete(to);
      throw error;
    }
  }

  private void copy(File from, File to, Path top, boolean inLink) throws IOException {
    boolean isLink = isLink(from);
    if (isLink && isRightThere(from, to, top) && linkAgain(from, to)) return;
    if (from.isDirectory()) {
      // A link inside of a link may lead back to where the copy began.
      if (isLink && inLink) return;
      File[] entries = from.listFiles();
      if (entries == null) throw new IOException("Unable to read " + from.getName());
      if (!to.isDirectory() && !to.mkdir()) {
        throw new IOException("Couldn't create the folder " + to.getName());
      }
      for (File entry : entries) {
        copy(entry, new File(to, entry.getName()), top, inLink || isLink);
      }
    } else if (from.isFile()) {
      copyFile(from, to);
    } else if (!from.exists() && !isLink) {
      throw new FileNotFoundException(from.getName());
    }
  }

  void copyFile(File from, File to) throws IOException {
    try (
      InputStream in = new FileInputStream(from);
      OutputStream out = new FileOutputStream(to)
    ) {
      byte[] part = new byte[64 * 1024];
      int size;
      while ((size = in.read(part)) != -1) out.write(part, 0, size);
    }
    if (from.canExecute()) to.setExecutable(true);
  }

  /** @return false where links are not possible, as on a memory card */
  boolean linkAgain(File link, File to) {
    try {
      Files.createSymbolicLink(to.toPath(), Files.readSymbolicLink(link.toPath()));
      return true;
    } catch (IOException | UnsupportedOperationException error) {
      return false;
    }
  }

  /** Whether the link still leads to the same thing, or to its copy. */
  private static boolean isRightThere(File link, File to, Path top) throws IOException {
    Path target = Files.readSymbolicLink(link.toPath());
    if (target.isAbsolute() || !link.exists()) return true;
    Path here = link.toPath().resolveSibling(target).normalize();
    return (
      here.startsWith(top) || Files.exists(to.toPath().resolveSibling(target))
    );
  }
}
