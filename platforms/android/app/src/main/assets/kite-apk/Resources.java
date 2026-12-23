package kite.apk;

import com.reandroid.apk.ApkModule;
import com.reandroid.apk.ApkModuleXmlEncoder;
import com.reandroid.archive.FileInputSource;
import com.reandroid.arsc.chunk.PackageBlock;
import com.reandroid.arsc.coder.xml.XmlEncodeException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.w3c.dom.Attr;
import org.w3c.dom.Document;
import org.w3c.dom.Element;

/** Pictures, layouts, texts and the manifest in the format Android reads. */
final class Resources {

  private static final Set<String> FOLDERS = Set.of(
    "anim", "animator", "color", "drawable", "font", "interpolator",
    "layout", "menu", "mipmap", "raw", "transition", "xml"
  );

  private final Project project;
  private final Path apk;
  private final Path res;
  private final Names names;
  private final Values values;
  private final Map<String, Path> raw = new LinkedHashMap<>();
  private final Map<String, String> seen = new LinkedHashMap<>();

  Resources(Project project, Path work) {
    this.project = project;
    this.apk = work.resolve("apk");
    this.res = apk.resolve("resources/app/res");
    this.names = new Names(project);
    this.values = new Values(project, names);
  }

  /** Reads everything, gives each resource its number and writes the R class. */
  void prepare() throws Exception {
    for (Path folder : project.resources) {
      for (Path file : Disk.list(folder, Resources::visible)) add(folder, file);
    }
    Document manifest = Manifest.complete(project);
    change(manifest, project.shortPath(project.manifest));
    Xml.write(manifest, apk.resolve("AndroidManifest.xml"));
    values.write(res);
    names.check();
    names.writeTable(res.resolve("values/public.xml"));
    names.writeClass(apk.resolveSibling("java"));
    for (Path folder : project.assets) {
      Disk.copyAll(folder, apk.resolve("root/assets"), Resources::visible);
    }
    for (Path folder : project.nativeLibraries) {
      Disk.copyAll(folder, apk.resolve("root/lib"), Resources::visible);
    }
  }

  int count() {
    return names.count();
  }

  Path pack(Path work) throws Exception {
    Path file = work.resolve("unsigned.apk");
    try {
      ApkModuleXmlEncoder encoder = new ApkModuleXmlEncoder();
      encoder.scanDirectory(apk.toFile());
      ApkModule module = encoder.getApkModule();
      PackageBlock table = module.getTableBlock().pickOne();
      if (table != null) values.setTexts(table);
      raw.forEach((path, source) -> module.add(new FileInputSource(source.toFile(), path)));
      module.refreshTable();
      module.writeApk(file.toFile());
      module.close();
    } catch (XmlEncodeException error) {
      throw new BuildError(error.getMessage());
    }
    return file;
  }

  private void add(Path folder, Path file) throws Exception {
    String place = project.shortPath(file);
    Path path = folder.relativize(file);
    if (path.getNameCount() != 2) {
      throw new BuildError(place + ": res/ has folders like res/layout, and no folders in them");
    }
    String directory = path.getName(0).toString();
    String type = directory.replaceAll("-.*", "");
    String fileName = path.getName(1).toString();
    if (type.equals("values")) {
      if (!fileName.endsWith(".xml")) throw new BuildError(place + " is not an XML file");
      values.read(Xml.read(file, place), directory.substring(type.length()), place);
      return;
    }
    if (!FOLDERS.contains(type)) throw new BuildError(place + ": Android has no folder res/" + type);
    String name = fileName.replaceAll("\\..*", "");
    if (!name.matches("[a-z][a-z0-9_]*")) {
      throw new BuildError(place + ": use only small letters, digits and _ in the name, starting with a letter");
    }
    if (fileName.endsWith(".9.png")) {
      throw new BuildError(place + ": nine-patch pictures are not supported. Use a shape in res/drawable.");
    }
    String other = seen.put(directory + "/" + name, place);
    if (other != null) throw new BuildError(place + " and " + other + " have the same name");
    names.add(type, name);
    Path target = res.resolve(path.toString());
    if (type.equals("raw") || !fileName.endsWith(".xml")) {
      Disk.copy(file, target);
      if (fileName.endsWith(".xml")) raw.put("res/" + path, file);
      return;
    }
    Document document = Xml.read(file, place);
    change(document, place);
    Xml.write(document, target);
  }

  /** Attribute values as the encoder wants them, checked on the way. */
  private void change(Document document, String place) {
    List<Element> elements = Xml.all(document.getDocumentElement());
    // An id can be used above the element that makes it.
    for (Element element : elements) {
      for (Attr attribute : Xml.attributes(element)) names.addId(attribute.getValue());
    }
    for (Element element : elements) {
      if (element.getTagName().startsWith("aapt:")) {
        throw new BuildError(place + ": <aapt:attr> is not supported. Put it in its own file.");
      }
      for (Attr attribute : Xml.attributes(element)) {
        String space = attribute.getNamespaceURI();
        if (Xml.TOOLS.equals(space)) element.removeAttributeNode(attribute);
        else if ("http://www.w3.org/2000/xmlns/".equals(space)) {
          if (Xml.TOOLS.equals(attribute.getValue())) element.removeAttributeNode(attribute);
        } else attribute.setValue(names.value(attribute, place));
      }
    }
  }

  private static boolean visible(Path path) {
    String name = path.getFileName().toString();
    return !name.startsWith(".") && !name.endsWith("~") && Files.exists(path);
  }
}
