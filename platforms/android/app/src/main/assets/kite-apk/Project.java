package kite.apk;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** What is built: read from the project folder, the same for every kind of app. */
final class Project {

  static final int SDK = 36;

  private static final Pattern ID = Pattern.compile("[a-zA-Z]\\w*(\\.[a-zA-Z]\\w*)+");

  Path root;
  Path manifest;
  String name;
  /** The app's id on the phone, and the package its R class is in. */
  String id;
  String namespace;
  String versionName = "1.0";
  int versionCode = 1;
  int minSdk = 26;
  int targetSdk = SDK;
  final List<Path> sources = new ArrayList<>();
  final List<Path> resources = new ArrayList<>();
  final List<Path> assets = new ArrayList<>();
  final List<Path> nativeLibraries = new ArrayList<>();
  final List<Path> libraries = new ArrayList<>();
  private Boolean kotlin;

  static Project open(Path root, Path work) throws Exception {
    Project project = new Project();
    project.root = root;
    for (String place : List.of("app/src/main", "src/main", "app", "")) {
      Path folder = root.resolve(place);
      if (Files.isRegularFile(folder.resolve("AndroidManifest.xml"))) {
        project.readAndroid(folder);
        return project.checked();
      }
    }
    new WebApp(project, work).read();
    return project.checked();
  }

  boolean usesKotlin() throws IOException {
    if (kotlin == null) {
      kotlin = false;
      for (Path folder : sources) {
        if (!Disk.list(folder, ".kt").isEmpty()) kotlin = true;
      }
    }
    return kotlin;
  }

  String shortPath(Path path) {
    return path.startsWith(root) ? root.relativize(path).toString() : path.toString();
  }

  String fileName() {
    String clean = name.replaceAll("[^\\p{L}\\p{M}\\p{N}._ -]", "").trim().replace(' ', '-');
    return (clean.isEmpty() ? "app" : clean) + "-" + versionName;
  }

  private Project checked() {
    if (!ID.matcher(id).matches()) {
      throw new BuildError(
        "\"" + id + "\" is not an app id. Use one like com.example.myapp: letters, digits and dots."
      );
    }
    if (!versionName.matches("[\\w.+-]+")) {
      throw new BuildError("\"" + versionName + "\" is not a version. Use one like 1.0.0.");
    }
    if (minSdk < 24) minSdk = 24;
    return this;
  }

  /** A native project: Android Studio's folders, or everything in one folder. */
  private void readAndroid(Path main) throws Exception {
    manifest = main.resolve("AndroidManifest.xml");
    for (String folder : List.of("java", "kotlin", "src")) add(sources, main.resolve(folder));
    add(resources, main.resolve("res"));
    add(assets, main.resolve("assets"));
    add(nativeLibraries, main.resolve("jniLibs"));
    for (Path folder : List.of(root.resolve("libs"), root.resolve("app/libs"))) {
      libraries.addAll(Disk.list(folder, ".jar"));
    }
    for (String script : List.of("app/build.gradle", "app/build.gradle.kts", "build.gradle", "build.gradle.kts")) {
      Path file = root.resolve(script);
      if (Files.isRegularFile(file)) readGradle(file);
    }
    Manifest.fill(this);
  }

  private void readGradle(Path file) throws IOException {
    String text = Disk.read(file).replaceAll("(?m)^\\s*//.*$", "");
    refuseMaven(file, text);
    namespace = value(text, "namespace", namespace);
    id = value(text, "applicationId", id);
    versionName = value(text, "versionName", versionName);
    versionCode = number(text, "versionCode", versionCode);
    minSdk = number(text, "minSdk(?:Version)?", minSdk);
    targetSdk = Math.min(SDK, number(text, "targetSdk(?:Version)?", targetSdk));
  }

  private void refuseMaven(Path file, String text) {
    Matcher matcher = Pattern.compile(
      "(?m)^\\s*(?:implementation|api|kapt|ksp)\\b[ (]+(?!files|fileTree)([^)\\n]+)"
    ).matcher(text);
    List<String> names = new ArrayList<>();
    while (matcher.find()) names.add(matcher.group(1).replaceAll("[\"'(]", "").trim());
    if (names.isEmpty()) return;
    throw new BuildError(
      shortPath(file) + " needs libraries that kite-apk cannot add: " + String.join(", ", names) +
      ".\nIt builds apps that use Android's own classes and the .jar files in libs/."
    );
  }

  private static String value(String text, String key, String otherwise) {
    Matcher matcher = Pattern.compile("\\b" + key + "\\s*=?\\s*[\"']([^\"']+)[\"']").matcher(text);
    return matcher.find() ? matcher.group(1) : otherwise;
  }

  private static int number(String text, String key, int otherwise) {
    Matcher matcher = Pattern.compile("\\b" + key + "\\s*(?:=|\\()?\\s*(\\d+)").matcher(text);
    return matcher.find() ? Integer.parseInt(matcher.group(1)) : otherwise;
  }

  private static void add(List<Path> list, Path folder) {
    if (Files.isDirectory(folder)) list.add(folder);
  }
}
