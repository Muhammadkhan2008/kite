package kite.apk;

import java.io.DataInputStream;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import java.util.TreeSet;
import java.util.zip.ZipFile;

/**
 * javac knows all of desktop Java, Android only a part of it. A class that is
 * missing on phones is found here instead of as a crash in the app.
 */
final class AndroidOnly {

  private static final Set<String> MADE_BY_JAVAC = Set.of(
    "java/lang/invoke/StringConcatFactory",
    "java/lang/invoke/LambdaMetafactory",
    "java/lang/invoke/MethodHandles$Lookup",
    "java/lang/runtime/ObjectMethods"
  );

  static void check(Path classes, File androidJar) throws IOException {
    Set<String> missing = new TreeSet<>();
    try (ZipFile android = new ZipFile(androidJar)) {
      for (Path file : Disk.list(classes, ".class")) {
        for (String name : names(file)) {
          if (!name.startsWith("java/") && !name.startsWith("javax/")) continue;
          if (MADE_BY_JAVAC.contains(name)) continue;
          if (android.getEntry(name + ".class") == null) {
            missing.add(name.replace('/', '.').replace('$', '.'));
          }
        }
      }
    }
    if (!missing.isEmpty()) {
      throw new BuildError("Android does not have " + String.join(", ", missing));
    }
  }

  /** The classes a class file uses, from its constant pool. */
  private static Set<String> names(Path file) throws IOException {
    Set<String> names = new TreeSet<>();
    try (DataInputStream input = new DataInputStream(Files.newInputStream(file))) {
      input.skipBytes(8);
      int size = input.readUnsignedShort();
      String[] texts = new String[size];
      int[] classes = new int[size];
      for (int index = 1; index < size; index++) {
        int tag = input.readUnsignedByte();
        switch (tag) {
          case 1 -> texts[index] = input.readUTF();
          case 7 -> classes[index] = input.readUnsignedShort();
          case 8, 16, 19, 20 -> input.skipNBytes(2);
          case 15 -> input.skipNBytes(3);
          case 5, 6 -> {
            input.skipNBytes(8);
            index++;
          }
          default -> input.skipNBytes(4);
        }
      }
      for (int index : classes) {
        if (index != 0) names.add(texts[index].replaceAll("^\\[+L?|;$", ""));
      }
    }
    return names;
  }
}
