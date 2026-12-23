package kite.apk;

import com.reandroid.arsc.chunk.PackageBlock;
import com.reandroid.arsc.value.Entry;
import com.reandroid.arsc.value.ResValueMap;
import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;

/** res/values: texts, colours, sizes, lists and styles. */
final class Values {

  private static final String XLIFF = "urn:oasis:names:tc:xliff:document:1.2";
  private static final String NUMBER = "[+-]?(\\d+\\.?\\d*|\\.\\d+)";
  private static final Map<String, String> SHAPES = Map.of(
    "color", "#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})",
    "dimen", NUMBER + "(dp|dip|sp|px|pt|in|mm)",
    "integer", "[+-]?\\d+|0x[0-9a-fA-F]+",
    "bool", "true|false",
    "fraction", NUMBER + "%p?"
  );

  /** A text the table gets directly, so that no character of it is changed. */
  private record Text(String qualifiers, String type, String name, int index, String text) {}

  private final Project project;
  private final Names names;
  private final List<Text> texts = new ArrayList<>();
  /** "values-night/styles" to the elements of that file. */
  private final Map<String, Document> files = new LinkedHashMap<>();
  private final Set<String> seen = new HashSet<>();

  Values(Project project, Names names) {
    this.project = project;
    this.names = names;
  }

  void read(Document document, String qualifiers, String place) throws Exception {
    Element root = document.getDocumentElement();
    if (!root.getTagName().equals("resources")) throw new BuildError(place + " needs <resources>");
    unwrapNotes(root);
    for (Element element : Xml.children(root)) {
      String tag = element.getTagName();
      if (Set.of("eat-comment", "skip", "public").contains(tag)) continue;
      if (tag.equals("declare-styleable")) {
        throw new BuildError(place + ": <declare-styleable> is not supported");
      }
      String type = tag.equals("item") ? element.getAttribute("type") : tag;
      if (type.endsWith("array")) type = "array";
      String name = element.getAttribute("name");
      String where = place + ": <" + tag + " name=\"" + name + "\">";
      if (!name.matches("[A-Za-z_][\\w.-]*")) throw new BuildError(where + " needs a name of letters, digits and _");
      if (!seen.add(qualifiers + "/" + type + "/" + name)) throw new BuildError(where + " is there twice");
      names.add(type, name);
      switch (type) {
        case "string" -> string(element, qualifiers, name, where);
        case "array" -> list(element, qualifiers, name, "item", where);
        case "plurals" -> list(element, qualifiers, name, "item", where);
        case "style" -> style(element, name, where);
        case "id" -> element.setTextContent("");
        case "attr" -> {
          element.setAttribute("formats", element.getAttribute("format"));
          for (Element choice : Xml.children(element)) names.add("id", choice.getAttribute("name"));
        }
        default -> single(element, type, where);
      }
      add("values" + qualifiers + "/" + (type.equals("plurals") ? type : type + "s"), element);
    }
  }

  void write(Path res) throws Exception {
    for (Map.Entry<String, Document> file : files.entrySet()) {
      Xml.write(file.getValue(), res.resolve(file.getKey() + ".xml"));
    }
  }

  void setTexts(PackageBlock table) throws IOException {
    for (Text text : texts) {
      Entry entry = table.getOrCreate(text.qualifiers, text.type, text.name);
      if (text.index < 0) {
        entry.setValueAsString(text.text);
        continue;
      }
      ResValueMap item = entry.getResValueMapArray().get(text.index);
      item.setValueAsString(text.text);
    }
  }

  private void string(Element element, String qualifiers, String name, String where) {
    if (!isText(element)) {
      if (Xml.children(element).isEmpty()) {
        element.setTextContent(names.plain(element.getTextContent().strip(), where));
      } else readable(element);
      return;
    }
    texts.add(new Text(qualifiers, "string", name, -1, Texts.read(element.getTextContent())));
    element.setTextContent("text");
  }

  private void list(Element list, String qualifiers, String name, String tag, String where) {
    String type = list.getTagName().equals("plurals") ? "plurals" : "array";
    boolean words = !list.getTagName().equals("integer-array");
    int index = 0;
    for (Element item : Xml.children(list)) {
      if (!item.getTagName().equals(tag)) throw new BuildError(where + ": only <item> belongs here");
      String text = item.getTextContent().strip();
      boolean literal = words && isText(item) && !(list.getTagName().equals("array") && isValue(text));
      if (literal) {
        texts.add(new Text(qualifiers, type, name, index, Texts.read(item.getTextContent())));
        item.setTextContent("text");
      } else if (isText(item)) item.setTextContent(text);
      else if (Xml.children(item).isEmpty()) item.setTextContent(names.plain(text, where));
      else readable(item);
      index++;
    }
  }

  private void style(Element style, String name, String where) {
    String parent = style.getAttribute("parent");
    if (style.hasAttribute("parent")) {
      if (!parent.isEmpty()) {
        String full = parent.startsWith("android:") ? "@android:style/" + parent.substring(8) : parent;
        if (!full.matches("@.*")) full = "@style/" + full;
        style.setAttribute("parent", names.plain(full.replace("/style/", "/"), where));
      } else style.removeAttribute("parent");
    } else if (name.contains(".")) {
      String above = name.substring(0, name.lastIndexOf('.'));
      style.setAttribute("parent", names.plain("@style/" + above, where));
    }
    for (Element item : Xml.children(style)) {
      String attribute = item.getAttribute("name");
      String value = names.plain(item.getTextContent().strip(), where);
      if (attribute.startsWith("android:")) {
        value = names.checked(attribute.substring(8), value, where + " " + attribute);
      } else names.plain("?attr/" + attribute, where);
      item.setTextContent(value);
    }
  }

  private void single(Element element, String type, String where) {
    String text = element.getTextContent().strip();
    String shape = SHAPES.get(type);
    if (text.startsWith("@") || text.startsWith("?")) text = names.plain(text, where);
    else if (shape != null && !text.matches(element.getTagName().equals("item") ? shape + "|" + NUMBER : shape)) {
      throw new BuildError(where + ": \"" + text + "\" is not a value of this kind");
    }
    element.setTextContent(text);
  }

  /** <xliff:g> only tells translators what a part of the text is. */
  private static void unwrapNotes(Element root) {
    for (Element element : Xml.all(root)) {
      if (element == root || !XLIFF.equals(element.getNamespaceURI())) continue;
      while (element.getFirstChild() != null) {
        element.getParentNode().insertBefore(element.getFirstChild(), element);
      }
      element.getParentNode().removeChild(element);
    }
    root.normalize();
  }

  /** Text with <b> and the like keeps its tags; only the words are read. */
  private void readable(Node parent) {
    for (Node node = parent.getFirstChild(); node != null; node = node.getNextSibling()) {
      if (node.getNodeType() == Node.TEXT_NODE) {
        String text = node.getNodeValue();
        String start = text.matches("(?s)\\s.*") ? " " : "";
        String end = text.matches("(?s).*\\s") && !text.isBlank() ? " " : "";
        node.setNodeValue(start + Texts.read(text) + end);
      } else readable(node);
    }
  }

  private void add(String file, Element element) throws Exception {
    Document document = files.get(file);
    if (document == null) files.put(file, document = Xml.parse("<resources/>"));
    document.getDocumentElement().appendChild(document.importNode(element, true));
  }

  private static boolean isText(Element element) {
    String text = element.getTextContent().strip();
    return Xml.children(element).isEmpty() && !text.matches("@(\\w+:)?\\w+/[\\w.]+|@null|@empty|\\?.*[/:].*");
  }

  private static boolean isValue(String text) {
    return SHAPES.values().stream().anyMatch(text::matches);
  }
}
