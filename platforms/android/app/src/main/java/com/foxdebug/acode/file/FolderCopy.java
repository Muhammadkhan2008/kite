package com.foxdebug.acode.file;

import android.content.Context;
import android.net.Uri;
import android.provider.DocumentsContract;
import androidx.documentfile.provider.DocumentFile;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Puts a copy of a file into a folder of the user, under exactly the given
 * name. A file that is already there stays until the new copy is complete.
 */
public final class FolderCopy {

  private static final String UNFINISHED = ".part";

  private FolderCopy() {}

  /**
   * @param folder address of the folder as Kite writes it: a file address, or
   *     the tree the user gave access to, "::" and the folder in it
   */
  public static void copy(Context context, String from, String folder, String name)
    throws IOException {
    try (InputStream in = read(context, Uri.parse(from))) {
      if (in == null) throw new IOException("The file cannot be read");
      if (folder.startsWith("file:")) {
        intoFolder(in, new File(Uri.parse(folder).getPath()), name);
      } else {
        intoTree(context, in, folder, name);
      }
    }
  }

  private static InputStream read(Context context, Uri from) throws IOException {
    if ("file".equalsIgnoreCase(from.getScheme())) {
      return new FileInputStream(from.getPath());
    }
    return context.getContentResolver().openInputStream(from);
  }

  private static void intoFolder(InputStream in, File folder, String name)
    throws IOException {
    if (!folder.isDirectory() && !folder.mkdirs()) {
      throw new IOException("The folder is not accessible");
    }
    File copy = new File(folder, name + UNFINISHED);
    try {
      write(in, new FileOutputStream(copy));
      if (!copy.renameTo(new File(folder, name))) {
        throw new IOException("Unable to replace " + name);
      }
    } finally {
      copy.delete();
    }
  }

  private static void intoTree(Context context, InputStream in, String address, String name)
    throws IOException {
    DocumentFile folder = DocumentFile.fromTreeUri(context, documentOf(address));
    if (folder == null || !folder.isDirectory()) {
      throw new IOException("The folder is not accessible");
    }
    DocumentFile left = folder.findFile(name + UNFINISHED);
    if (left != null) left.delete();
    // Android adds an ending of its own to every other type.
    DocumentFile copy = folder.createFile("application/octet-stream", name + UNFINISHED);
    if (copy == null) throw new IOException("Unable to create a file in this folder");
    boolean complete = false;
    try {
      write(in, context.getContentResolver().openOutputStream(copy.getUri()));
      complete = true;
    } finally {
      if (!complete) copy.delete();
    }
    DocumentFile old = folder.findFile(name);
    if (old != null) old.delete();
    if (!copy.renameTo(name)) {
      throw new IOException("The copy is complete, but its name is " + name + UNFINISHED);
    }
  }

  private static Uri documentOf(String address) {
    String[] parts = address.split("::", 2);
    Uri tree = Uri.parse(parts[0]);
    if (parts.length == 1) return tree;
    return DocumentsContract.buildDocumentUriUsingTree(tree, parts[1]);
  }

  private static void write(InputStream in, OutputStream target) throws IOException {
    if (target == null) throw new IOException("The file cannot be written");
    try (OutputStream out = target) {
      byte[] part = new byte[64 * 1024];
      int size;
      while ((size = in.read(part)) != -1) out.write(part, 0, size);
    }
  }
}
