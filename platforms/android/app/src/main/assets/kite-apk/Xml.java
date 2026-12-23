package kite.apk;

import java.io.StringReader;
import java.io.StringWriter;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import org.w3c.dom.Attr;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NamedNodeMap;
import org.w3c.dom.Node;
import org.xml.sax.InputSource;
import org.xml.sax.SAXParseException;

/** Reading, changing and writing XML files. */
final class Xml {

  static final String ANDROID = "http://schemas.android.com/apk/res/android";
  static final String TOOLS = "http://schemas.android.com/tools";

  static Document read(Path file, String shortPath) throws Exception {
    try {
      return parse(new InputSource(Files.newInputStream(file)));
    } catch (SAXParseException error) {
      throw new BuildError(shortPath + ":" + error.getLineNumber() + ": " + error.getMessage());
    }
  }

  static Document parse(String text) throws Exception {
    return parse(new InputSource(new StringReader(text)));
  }

  static void write(Document document, Path file) throws Exception {
    StringWriter text = new StringWriter();
    TransformerFactory.newInstance()
      .newTransformer()
      .transform(new DOMSource(document), new StreamResult(text));
    Disk.write(file, text.toString());
  }

  static List<Element> children(Node parent) {
    List<Element> list = new ArrayList<>();
    for (Node node = parent.getFirstChild(); node != null; node = node.getNextSibling()) {
      if (node instanceof Element element) list.add(element);
    }
    return list;
  }

  /** The element and everything in it. */
  static List<Element> all(Element root) {
    List<Element> list = new ArrayList<>(List.of(root));
    for (Element child : children(root)) list.addAll(all(child));
    return list;
  }

  static List<Attr> attributes(Element element) {
    List<Attr> list = new ArrayList<>();
    NamedNodeMap map = element.getAttributes();
    for (int index = 0; index < map.getLength(); index++) list.add((Attr) map.item(index));
    return list;
  }

  static String get(Element element, String name) {
    return element.hasAttributeNS(ANDROID, name) ? element.getAttributeNS(ANDROID, name) : null;
  }

  static void set(Element element, String name, Object value) {
    element.setAttributeNS(ANDROID, "android:" + name, String.valueOf(value));
  }

  private static Document parse(InputSource source) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setNamespaceAware(true);
    factory.setCoalescing(true);
    factory.setIgnoringComments(true);
    factory.setExpandEntityReferences(true);
    factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
    factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
    factory.setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd", false);
    DocumentBuilder builder = factory.newDocumentBuilder();
    builder.setErrorHandler(null);
    return builder.parse(source);
  }
}
