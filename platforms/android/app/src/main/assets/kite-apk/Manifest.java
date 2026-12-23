package kite.apk;

import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import org.w3c.dom.Attr;
import org.w3c.dom.Document;
import org.w3c.dom.Element;

/** Completes AndroidManifest.xml with what Gradle would add. */
final class Manifest {

  private static final Set<String> COMPONENTS = Set.of(
    "activity", "activity-alias", "service", "receiver", "provider"
  );

  /** Fills in what only the manifest says. */
  static void fill(Project project) throws Exception {
    Element root = read(project).getDocumentElement();
    String fallback = root.getAttribute("package");
    if (project.namespace == null) project.namespace = fallback;
    if (project.namespace.isEmpty()) {
      throw new BuildError(
        project.shortPath(project.manifest) + " needs a package, for example package=\"com.example.myapp\""
      );
    }
    if (project.id == null) project.id = project.namespace;
    String code = Xml.get(root, "versionCode");
    if (code != null) project.versionCode = number(project, "versionCode", code);
    String version = Xml.get(root, "versionName");
    if (version != null) project.versionName = version;
    for (Element child : Xml.children(root)) {
      if (!child.getTagName().equals("uses-sdk")) continue;
      String min = Xml.get(child, "minSdkVersion");
      String target = Xml.get(child, "targetSdkVersion");
      if (min != null) project.minSdk = number(project, "minSdkVersion", min);
      if (target != null) project.targetSdk = Math.min(Project.SDK, number(project, "targetSdkVersion", target));
    }
    project.name = project.root.getFileName().toString();
  }

  static Document complete(Project project) throws Exception {
    Document document = read(project);
    Element root = document.getDocumentElement();
    root.setAttribute("package", project.id);
    root.setAttribute("platformBuildVersionCode", String.valueOf(Project.SDK));
    root.setAttribute("platformBuildVersionName", "16");
    Xml.set(root, "compileSdkVersion", Project.SDK);
    Xml.set(root, "compileSdkVersionCodename", "16");
    Xml.set(root, "versionCode", project.versionCode);
    Xml.set(root, "versionName", project.versionName);
    Element application = null;
    for (Element child : Xml.children(root)) {
      if (child.getTagName().equals("uses-sdk")) root.removeChild(child);
      if (child.getTagName().equals("application")) application = child;
    }
    if (application == null) {
      throw new BuildError(project.shortPath(project.manifest) + " has no <application>");
    }
    Element sdk = document.createElement("uses-sdk");
    Xml.set(sdk, "minSdkVersion", project.minSdk);
    Xml.set(sdk, "targetSdkVersion", project.targetSdk);
    root.insertBefore(sdk, root.getFirstChild());
    for (Element element : Xml.all(root)) {
      for (Attr attribute : Xml.attributes(element)) {
        attribute.setValue(attribute.getValue().replace("${applicationId}", project.id));
      }
    }
    fullNames(project, application);
    return document;
  }

  private static void fullNames(Project project, Element application) {
    for (String name : List.of("name", "backupAgent", "appComponentFactory")) {
      fullName(project, application, name);
    }
    boolean canStart = false;
    for (Element component : Xml.children(application)) {
      if (!COMPONENTS.contains(component.getTagName())) continue;
      fullName(project, component, "name");
      fullName(project, component, "targetActivity");
      fullName(project, component, "parentActivityName");
      boolean open = false;
      for (Element inner : Xml.all(component)) {
        if (inner.getTagName().equals("intent-filter")) open = true;
        if ("android.intent.category.LAUNCHER".equals(Xml.get(inner, "name"))) canStart = true;
      }
      if (open && Xml.get(component, "exported") == null && project.targetSdk >= 31) {
        throw new BuildError(
          project.shortPath(project.manifest) + ": <" + component.getTagName() + " " +
          Xml.get(component, "name") + "> has an intent filter, so it needs android:exported=\"true\" or \"false\""
        );
      }
    }
    if (!canStart) Main.say("Note     no activity has the LAUNCHER category, so the app gets no icon.");
  }

  private static void fullName(Project project, Element element, String attribute) {
    String name = Xml.get(element, attribute);
    if (name == null || name.isEmpty()) return;
    if (name.startsWith(".")) Xml.set(element, attribute, project.namespace + name);
    else if (!name.contains(".")) Xml.set(element, attribute, project.namespace + "." + name);
  }

  private static Document read(Project project) throws Exception {
    Path file = project.manifest;
    return Xml.read(file, project.shortPath(file));
  }

  private static int number(Project project, String name, String value) {
    try {
      return Integer.decode(value);
    } catch (NumberFormatException error) {
      throw new BuildError(
        project.shortPath(project.manifest) + ": android:" + name + " must be a number, not \"" + value + "\""
      );
    }
  }
}
