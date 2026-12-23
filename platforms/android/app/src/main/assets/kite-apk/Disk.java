package kite.apk;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Predicate;

/** What java.nio does not do in one call. */
final class Disk {

  static String read(Path file) throws IOException {
    return Files.readString(file, StandardCharsets.UTF_8);
  }

  static void write(Path file, String text) throws IOException {
    make(file.getParent());
    Files.writeString(file, text, StandardCharsets.UTF_8);
  }

  static void make(Path folder) throws IOException {
    Files.createDirectories(folder);
  }

  static void copy(Path from, Path to) throws IOException {
    make(to.getParent());
    Files.copy(from, to, StandardCopyOption.REPLACE_EXISTING);
  }

  /** Copies the files `wanted` accepts; it also decides which folders are entered. */
  static int copyAll(Path from, Path to, Predicate<Path> wanted) throws IOException {
    int count = 0;
    for (Path file : list(from, wanted)) {
      copy(file, to.resolve(from.relativize(file).toString()));
      count++;
    }
    return count;
  }

  /** Every file below `folder`, links to folders are not followed. */
  static List<Path> list(Path folder, Predicate<Path> wanted) throws IOException {
    List<Path> files = new ArrayList<>();
    if (!Files.isDirectory(folder)) return files;
    Files.walkFileTree(
      folder,
      new SimpleFileVisitor<>() {
        @Override
        public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes info) {
          return dir.equals(folder) || wanted.test(dir)
            ? FileVisitResult.CONTINUE
            : FileVisitResult.SKIP_SUBTREE;
        }

        @Override
        public FileVisitResult visitFile(Path file, BasicFileAttributes info) {
          if (Files.isRegularFile(file) && wanted.test(file)) files.add(file);
          return FileVisitResult.CONTINUE;
        }
      }
    );
    files.sort(null);
    return files;
  }

  static List<Path> list(Path folder, String... endings) throws IOException {
    return list(folder, path -> Files.isDirectory(path) || endsWith(path, endings));
  }

  private static boolean endsWith(Path path, String... endings) {
    for (String ending : endings) {
      if (path.getFileName().toString().endsWith(ending)) return true;
    }
    return false;
  }

  /** Deletes a folder kite-apk made itself. */
  static void delete(Path folder) throws IOException {
    if (!Files.isDirectory(folder)) return;
    Files.walkFileTree(
      folder,
      new SimpleFileVisitor<>() {
        @Override
        public FileVisitResult visitFile(Path file, BasicFileAttributes info)
          throws IOException {
          Files.delete(file);
          return FileVisitResult.CONTINUE;
        }

        @Override
        public FileVisitResult postVisitDirectory(Path dir, IOException error)
          throws IOException {
          Files.delete(dir);
          return FileVisitResult.CONTINUE;
        }
      }
    );
  }
}
