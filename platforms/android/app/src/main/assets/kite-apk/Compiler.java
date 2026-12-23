package kite.apk;

import com.android.tools.r8.CompilationFailedException;
import com.android.tools.r8.CompilationMode;
import com.android.tools.r8.D8;
import com.android.tools.r8.D8Command;
import com.android.tools.r8.Diagnostic;
import com.android.tools.r8.DiagnosticsHandler;
import com.android.tools.r8.OutputMode;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import javax.tools.DiagnosticCollector;
import javax.tools.JavaCompiler;
import javax.tools.JavaFileObject;
import javax.tools.StandardJavaFileManager;
import javax.tools.ToolProvider;

/** Java and Kotlin sources to the code Android runs. */
final class Compiler {

  private static final String KOTLIN = "/opt/kotlin/lib/kotlin-stdlib.jar";

  static Path compile(Project project, Path work) throws Exception {
    Path classes = work.resolve("classes");
    Disk.make(classes);
    List<Path> java = new ArrayList<>(Disk.list(work.resolve("java"), ".java"));
    for (Path folder : project.sources) java.addAll(Disk.list(folder, ".java"));
    if (project.usesKotlin()) kotlin(project, java, classes, work);
    javac(project, java, classes);
    AndroidOnly.check(classes, Main.tool("android.jar"));
    return classes;
  }

  static int dex(Project project, Path classes, Path work) throws Exception {
    List<Path> program = new ArrayList<>(Disk.list(classes, ".class"));
    program.addAll(project.libraries);
    if (project.usesKotlin()) program.add(Path.of(KOTLIN));
    Path output = work.resolve("apk/dex");
    Disk.make(output);
    Problems problems = new Problems();
    try {
      D8.run(
        D8Command.builder(problems)
          .addProgramFiles(program)
          .addLibraryFiles(Main.tool("android.jar").toPath())
          .setMinApiLevel(project.minSdk)
          .setMode(CompilationMode.RELEASE)
          .setOutput(output, OutputMode.DexIndexed)
          .build()
      );
    } catch (CompilationFailedException error) {
      throw new BuildError(String.join("\n", problems.errors));
    }
    return Disk.list(output, ".dex").size();
  }

  private static void javac(Project project, List<Path> files, Path classes)
    throws IOException {
    JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
    DiagnosticCollector<JavaFileObject> problems = new DiagnosticCollector<>();
    StandardJavaFileManager manager = compiler.getStandardFileManager(
      problems,
      Locale.ENGLISH,
      StandardCharsets.UTF_8
    );
    List<String> options = List.of(
      "--release", "17", "-proc:none", "-parameters",
      "-d", classes.toString(), "-cp", classpath(project, classes)
    );
    boolean done = compiler
      .getTask(null, manager, problems, options, null, manager.getJavaFileObjectsFromPaths(files))
      .call();
    if (done) return;
    StringBuilder text = new StringBuilder("the Java code has errors\n");
    problems
      .getDiagnostics()
      .stream()
      .filter(problem -> problem.getKind() == javax.tools.Diagnostic.Kind.ERROR)
      .limit(20)
      .forEach(problem -> {
        JavaFileObject source = problem.getSource();
        if (source != null) {
          text.append(project.shortPath(Path.of(source.toUri()))).append(':');
          text.append(problem.getLineNumber()).append(": ");
        }
        text.append(problem.getMessage(Locale.ENGLISH)).append('\n');
      });
    throw new BuildError(text.toString().trim());
  }

  private static void kotlin(Project project, List<Path> java, Path classes, Path work)
    throws Exception {
    if (!Files.exists(Path.of(KOTLIN))) {
      throw new BuildError("this project has Kotlin files. Run: kite-apk setup --kotlin");
    }
    List<String> command = new ArrayList<>(
      List.of("kotlinc", "-no-stdlib", "-no-reflect", "-jvm-target", "17", "-nowarn")
    );
    command.addAll(List.of("-cp", KOTLIN + File.pathSeparator + classpath(project, classes)));
    command.addAll(List.of("-d", classes.toString()));
    for (Path folder : project.sources) {
      for (Path file : Disk.list(folder, ".kt")) command.add(file.toString());
    }
    for (Path file : java) command.add(file.toString());
    Path output = work.resolve("kotlin.txt");
    Process process = new ProcessBuilder(command)
      .redirectErrorStream(true)
      .redirectOutput(output.toFile())
      .start();
    if (process.waitFor() == 0) return;
    String text = Disk.read(output).replace(project.root + "/", "");
    throw new BuildError("the Kotlin code has errors\n" + text.trim());
  }

  private static String classpath(Project project, Path classes) throws IOException {
    List<String> paths = new ArrayList<>();
    paths.add(Main.tool("android.jar").toString());
    paths.add(classes.toString());
    if (project.usesKotlin()) paths.add(KOTLIN);
    for (Path library : project.libraries) paths.add(library.toString());
    return String.join(File.pathSeparator, paths);
  }

  private static final class Problems implements DiagnosticsHandler {

    final List<String> errors = new ArrayList<>();

    @Override
    public void error(Diagnostic problem) {
      errors.add(problem.getDiagnosticMessage());
    }

    @Override
    public void warning(Diagnostic problem) {}

    @Override
    public void info(Diagnostic problem) {}
  }
}
