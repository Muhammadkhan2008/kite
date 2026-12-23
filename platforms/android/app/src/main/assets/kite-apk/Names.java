package kite.apk;

import com.reandroid.apk.AndroidFrameworks;
import com.reandroid.arsc.chunk.TableBlock;
import com.reandroid.arsc.coder.EncodeResult;
import com.reandroid.arsc.model.ResourceEntry;
import com.reandroid.arsc.value.Entry;
import com.reandroid.arsc.value.attribute.AttributeBag;
import java.io.IOException;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.w3c.dom.Attr;

/** The names of all resources: who uses them, and the number each one gets. */
final class Names {

  private static final Pattern REFERENCE = Pattern.compile(
    "([@?])([+*]?)(?:([\\w.]+):)?(?:(\\w+)/)?([\\w.-]+)"
  );

  private final Project project;
  private final TableBlock android;
  private final Map<String, TreeSet<String>> types = new TreeMap<>(
    (one, two) -> rank(one).compareTo(rank(two))
  );
  /** "type/name" of this app to the first file that uses it. */
  private final Map<String, String> used = new LinkedHashMap<>();

  Names(Project project) {
    this.project = project;
    this.android = AndroidFrameworks.getBestMatch(Project.SDK).getTableBlock();
  }

  void add(String type, String name) {
    types.computeIfAbsent(type, key -> new TreeSet<>()).add(name);
  }

  /** `@+id/name` makes the id it names. */
  void addId(String value) {
    if (value.startsWith("@+id/")) add("id", value.substring(5));
  }

  int count() {
    return types.values().stream().mapToInt(TreeSet::size).sum();
  }

  /** An attribute's value: a full reference, or text without aapt's escapes. */
  String value(Attr attribute, String place) {
    String where = place + ": " + attribute.getName() + "=\"" + attribute.getValue() + "\"";
    String text = attribute.getValue();
    String value = plain(text, where);
    if (!Xml.ANDROID.equals(attribute.getNamespaceURI())) return value;
    return checked(attribute.getLocalName(), value, where);
  }

  /** Refuses names Android does not know and values it cannot use. */
  String checked(String name, String value, String where) {
    ResourceEntry entry = android.getResource("android", "attr", name);
    if (entry == null) throw new BuildError(where + ": Android has no attribute \"" + name + "\"");
    if (value.matches("(?s)[@?\\\\].+")) return value;
    Entry definition = entry.get();
    AttributeBag bag = definition == null ? null : AttributeBag.create(definition);
    if (bag == null) return value;
    EncodeResult result = bag.encode(value);
    if (result == null || !result.isError()) return value;
    // The encoder knows 48.0 as a decimal number, but not 48.
    if (value.matches("[+-]?\\d+")) {
      EncodeResult decimal = bag.encode(value + ".0");
      if (decimal != null && !decimal.isError()) return value + ".0";
    }
    throw new BuildError(where + ": " + result.getError());
  }

  String plain(String text, String where) {
    if (text.startsWith("@{")) throw new BuildError(where + ": data binding is not supported");
    Matcher matcher = REFERENCE.matcher(text);
    boolean isReference = matcher.matches() && (text.charAt(0) == '?' || matcher.group(4) != null);
    if (!isReference) return Texts.protect(text);
    String type = matcher.group(4) == null ? "attr" : matcher.group(4);
    String owner = matcher.group(3);
    String name = matcher.group(5);
    String kind = matcher.group(1);
    if ("android".equals(owner)) {
      if (android.getResource("android", type, name) == null) {
        throw new BuildError(where + ": Android has no " + type + " \"" + name + "\"");
      }
      return kind + "android:" + type + "/" + name;
    }
    if (owner != null && !owner.equals(project.id) && !owner.equals(project.namespace)) {
      throw new BuildError(where + ": there is no package " + owner);
    }
    used.putIfAbsent(type + "/" + name, where);
    return kind + type + "/" + name;
  }

  void check() {
    used.forEach((key, where) -> {
      int slash = key.indexOf('/');
      TreeSet<String> known = types.get(key.substring(0, slash));
      if (known == null || !known.contains(key.substring(slash + 1))) {
        throw new BuildError(where + ": there is no " + key + " in res/");
      }
    });
  }

  void writeTable(Path file) throws IOException {
    StringBuilder text = new StringBuilder("<resources package=\"");
    text.append(project.id).append("\" id=\"0x7f\">\n");
    each((type, name, id) ->
      text.append(String.format("<public type=\"%s\" name=\"%s\" id=\"0x%08x\"/>\n", type, name, id))
    );
    Disk.write(file, text.append("</resources>\n").toString());
  }

  void writeClass(Path java) throws IOException {
    Path folder = java.resolve(project.namespace.replace('.', '/'));
    StringBuilder text = new StringBuilder("package " + project.namespace + ";\n\npublic final class R {\n");
    String[] open = { null };
    each((type, name, id) -> {
      if (!type.equals(open[0])) {
        if (open[0] != null) text.append("  }\n");
        text.append("  public static final class ").append(type).append(" {\n");
        open[0] = type;
      }
      text.append(
        String.format("    public static final int %s = 0x%08x;\n", name.replaceAll("[.-]", "_"), id)
      );
    });
    if (open[0] != null) text.append("  }\n");
    Disk.write(folder.resolve("R.java"), text.append("}\n").toString());
    Disk.write(
      folder.resolve("BuildConfig.java"),
      String.format(
        "package %s;\n\npublic final class BuildConfig {\n" +
        "  public static final boolean DEBUG = false;\n" +
        "  public static final String APPLICATION_ID = \"%s\";\n" +
        "  public static final int VERSION_CODE = %d;\n" +
        "  public static final String VERSION_NAME = \"%s\";\n}\n",
        project.namespace, project.id, project.versionCode, project.versionName
      )
    );
  }

  private void each(Numbered action) {
    int typeId = 0;
    for (Map.Entry<String, TreeSet<String>> type : types.entrySet()) {
      typeId++;
      int entryId = 0;
      for (String name : type.getValue()) {
        action.accept(type.getKey(), name, 0x7f000000 | (typeId << 16) | entryId++);
      }
    }
  }

  /** Attributes come first, as in every Android app. */
  private static String rank(String type) {
    return type.equals("attr") ? "" : type;
  }

  private interface Numbered {
    void accept(String type, String name, int id);
  }
}
