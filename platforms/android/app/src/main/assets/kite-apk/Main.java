package kite.apk;

import java.io.File;
import java.nio.file.Path;
import java.util.Locale;

/**
 * Makes an Android app from a web, Java or Kotlin project without Gradle and
 * without aapt2, which Google does not publish for phones.
 */
public final class Main {

  public static void main(String[] args) throws Exception {
    try {
      Path folder = Path.of(args.length > 1 ? args[1] : ".").toRealPath();
      if ("build".equals(args[0])) build(folder);
      else throw new BuildError("unknown command " + args[0]);
    } catch (BuildError error) {
      System.err.println("kite-apk: " + error.getMessage());
      System.exit(1);
    }
  }

  private static void build(Path folder) throws Exception {
    long start = System.currentTimeMillis();
    Path work = folder.resolve("build/kite-apk");
    Disk.delete(work);
    Disk.make(work);
    Project project = Project.open(folder, work);
    say("App      " + project.name + " (" + project.id + ") " + project.versionName);
    Resources resources = new Resources(project, work);
    resources.prepare();
    say("Pictures, texts and layouts: " + resources.count());
    Path classes = Compiler.compile(project, work);
    int dexFiles = Compiler.dex(project, classes, work);
    say("Code     compiled, " + dexFiles + (dexFiles == 1 ? " dex file" : " dex files"));
    Path unsigned = resources.pack(work);
    Path apk = folder.resolve("build/" + project.fileName() + ".apk");
    Signer.sign(unsigned, apk, project.minSdk);
    Disk.delete(work);
    say(
      String.format(
        Locale.ROOT,
        "Ready    %s  %.1f KB in %.1f s",
        apk,
        apk.toFile().length() / 1024.0,
        (System.currentTimeMillis() - start) / 1000.0
      )
    );
  }

  static void say(String line) {
    System.out.println(line);
  }

  static File tool(String name) {
    return new File(System.getProperty("kite.apk.home"), name);
  }
}
