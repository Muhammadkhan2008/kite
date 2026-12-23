package kite.apk;

import java.nio.file.Path;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.w3c.dom.Element;

/** An SVG picture as Android's vector: shapes, colours, lines and simple moves. */
final class SvgIcon {

  /** The icon of an app that has none: a sheet with a play mark. */
  static final String LETTERLESS =
    "<vector xmlns:android=\"" + Xml.ANDROID + "\" android:width=\"48dp\" android:height=\"48dp\" " +
    "android:viewportWidth=\"48\" android:viewportHeight=\"48\">" +
    "<path android:fillColor=\"#1f6feb\" android:pathData=\"M10,2h28a8,8 0 0 1 8,8v28a8,8 0 0 1 -8,8h-28a8,8 0 0 1 -8,-8v-28a8,8 0 0 1 8,-8z\"/>" +
    "<path android:fillColor=\"#ffffff\" android:pathData=\"M19,14l15,10l-15,10z\"/></vector>";

  private static final Map<String, String> COLORS = Map.of(
    "black", "#000000", "white", "#ffffff", "red", "#ff0000", "green", "#008000",
    "blue", "#0000ff", "yellow", "#ffff00", "orange", "#ffa500", "gray", "#808080",
    "currentcolor", "#000000"
  );
  private static final Pattern MOVE = Pattern.compile("(\\w+)\\s*\\(([^)]*)\\)");

  private final String place;
  private final Element svg;
  private final Map<String, Element> named = new HashMap<>();
  private final StringBuilder out = new StringBuilder();

  SvgIcon(Path file, String place) throws Exception {
    this.place = place;
    this.svg = Xml.read(file, place).getDocumentElement();
    for (Element element : Xml.all(svg)) named.put(element.getAttribute("id"), element);
  }

  String toVector() {
    String[] box = svg.getAttribute("viewBox").trim().split("[\\s,]+");
    double[] view = box.length == 4
      ? new double[] { Double.parseDouble(box[0]), Double.parseDouble(box[1]), Double.parseDouble(box[2]), Double.parseDouble(box[3]) }
      : new double[] { 0, 0, number(svg, "width", 0), number(svg, "height", 0) };
    if (view[2] <= 0 || view[3] <= 0) throw new BuildError(place + " needs a viewBox");
    out.append("<vector xmlns:android=\"").append(Xml.ANDROID).append("\" android:width=\"108dp\" android:height=\"108dp\"");
    attribute("viewportWidth", number(view[2]));
    attribute("viewportHeight", number(view[3]));
    out.append("><group");
    attribute("translateX", number(-view[0]));
    attribute("translateY", number(-view[1]));
    out.append('>');
    Map<String, String> style = new HashMap<>(Map.of("fill", "black", "stroke", "none", "stroke-width", "1"));
    inside(svg, read(svg, style));
    return out.append("</group></vector>").toString();
  }

  private void inside(Element parent, Map<String, String> style) {
    for (Element child : Xml.children(parent)) {
      String tag = child.getLocalName();
      switch (tag) {
        case "defs", "title", "desc", "metadata", "style" -> {}
        case "g" -> moved(child, () -> inside(child, read(child, style)));
        case "path", "rect", "circle", "ellipse", "line", "polygon", "polyline" ->
          moved(child, () -> shape(path(child, tag), read(child, style)));
        default -> throw new BuildError(place + ": <" + tag + "> cannot become an app icon. Use shapes and paths, or a png.");
      }
    }
  }

  private void moved(Element element, Runnable content) {
    Matcher matcher = MOVE.matcher(element.getAttribute("transform"));
    int groups = 0;
    while (matcher.find()) {
      String[] parts = matcher.group(2).trim().split("[\\s,]+");
      double one = Double.parseDouble(parts[0]);
      double two = parts.length > 1 ? Double.parseDouble(parts[1]) : 0;
      out.append("<group");
      switch (matcher.group(1)) {
        case "translate" -> {
          attribute("translateX", number(one));
          attribute("translateY", number(two));
        }
        case "scale" -> {
          attribute("scaleX", number(one));
          attribute("scaleY", number(parts.length > 1 ? two : one));
        }
        case "rotate" -> {
          attribute("rotation", number(one));
          attribute("pivotX", number(two));
          attribute("pivotY", number(parts.length > 2 ? Double.parseDouble(parts[2]) : 0));
        }
        default -> throw new BuildError(place + ": transform " + matcher.group(1) + " is not supported in an app icon");
      }
      out.append('>');
      groups++;
    }
    content.run();
    out.append("</group>".repeat(groups));
  }

  private void shape(String data, Map<String, String> style) {
    if (data.isBlank()) return;
    out.append("<path");
    attribute("pathData", data.replaceAll("\\s+", " ").trim());
    String fill = color(style.get("fill"));
    double all = decimal(style.getOrDefault("opacity", "1"));
    if (fill != null) {
      attribute("fillColor", fill);
      attribute("fillAlpha", number(all * decimal(style.getOrDefault("fill-opacity", "1"))));
      if ("evenodd".equals(style.get("fill-rule"))) attribute("fillType", "evenOdd");
    }
    String stroke = color(style.get("stroke"));
    if (stroke != null) {
      attribute("strokeColor", stroke);
      attribute("strokeWidth", number(decimal(style.get("stroke-width").replace("px", ""))));
      attribute("strokeAlpha", number(all * decimal(style.getOrDefault("stroke-opacity", "1"))));
      for (String end : new String[] { "linecap", "linejoin" }) {
        String value = style.get("stroke-" + end);
        if (value != null) attribute(end.equals("linecap") ? "strokeLineCap" : "strokeLineJoin", value);
      }
    }
    out.append("/>");
  }

  private String path(Element element, String tag) {
    double x = number(element, "x", 0);
    double y = number(element, "y", 0);
    switch (tag) {
      case "path":
        return element.getAttribute("d");
      case "rect":
        double width = number(element, "width", 0);
        double height = number(element, "height", 0);
        double rx = Math.min(number(element, "rx", number(element, "ry", 0)), width / 2);
        double ry = Math.min(number(element, "ry", rx), height / 2);
        return write("M%s,%sh%sa%s,%s 0 0 1 %s,%sv%sa%s,%s 0 0 1 %s,%sh%sa%s,%s 0 0 1 %s,%sv%sa%s,%s 0 0 1 %s,%sz",
          x + rx, y, width - 2 * rx, rx, ry, rx, ry, height - 2 * ry, rx, ry, -rx, ry,
          2 * rx - width, rx, ry, -rx, -ry, 2 * ry - height, rx, ry, rx, -ry);
      case "circle":
      case "ellipse":
        double r = number(element, "r", 0);
        double a = number(element, "rx", r);
        double b = number(element, "ry", r);
        return write("M%s,%sa%s,%s 0 1 0 %s,0a%s,%s 0 1 0 %s,0z",
          number(element, "cx", 0) - a, number(element, "cy", 0), a, b, 2 * a, a, b, -2 * a);
      case "line":
        return write("M%s,%sL%s,%s", number(element, "x1", 0), number(element, "y1", 0),
          number(element, "x2", 0), number(element, "y2", 0));
      default:
        String points = element.getAttribute("points").trim();
        return points.isEmpty() ? "" : "M" + points + (tag.equals("polygon") ? "z" : "");
    }
  }

  /** The look an element has: its parent's, its own attributes, its style="". */
  private static Map<String, String> read(Element element, Map<String, String> parent) {
    Map<String, String> style = new HashMap<>(parent);
    for (String name : new String[] {
      "fill", "stroke", "stroke-width", "opacity", "fill-opacity", "stroke-opacity",
      "fill-rule", "stroke-linecap", "stroke-linejoin"
    }) {
      if (element.hasAttribute(name)) style.put(name, element.getAttribute(name).trim());
    }
    for (String part : element.getAttribute("style").split(";")) {
      int colon = part.indexOf(':');
      if (colon > 0) style.put(part.substring(0, colon).trim(), part.substring(colon + 1).trim());
    }
    return style;
  }

  private String color(String value) {
    String text = value.trim().toLowerCase(Locale.ROOT);
    if (text.equals("none") || text.equals("transparent")) return null;
    Matcher link = Pattern.compile("url\\(['\"]?#([^)'\"]+)['\"]?\\).*").matcher(value);
    if (link.matches() && named.get(link.group(1)) != null) {
      // A gradient becomes its first colour.
      for (Element stop : Xml.all(named.get(link.group(1)))) {
        String first = read(stop, Map.of()).getOrDefault("stop-color", stop.getAttribute("stop-color"));
        if (!first.isEmpty()) return color(first);
      }
    }
    if (text.matches("#[0-9a-f]{3}|#[0-9a-f]{6}")) return text;
    Matcher rgb = Pattern.compile("rgb\\((\\d+)[\\s,]+(\\d+)[\\s,]+(\\d+)\\)").matcher(text);
    if (rgb.matches()) {
      return String.format("#%02x%02x%02x", Integer.parseInt(rgb.group(1)), Integer.parseInt(rgb.group(2)), Integer.parseInt(rgb.group(3)));
    }
    String known = COLORS.get(text);
    if (known == null) throw new BuildError(place + ": write the colour \"" + value + "\" like #1f6feb");
    return known;
  }

  private void attribute(String name, String value) {
    out.append(" android:").append(name).append("=\"").append(value.replace("&", "&amp;").replace("\"", "&quot;")).append('"');
  }

  private double number(Element element, String name, double otherwise) {
    String text = element.getAttribute(name).replaceAll("(px|dp)$", "").trim();
    return text.isEmpty() ? otherwise : decimal(text);
  }

  private double decimal(String text) {
    try {
      return text.endsWith("%") ? Double.parseDouble(text.replace("%", "")) / 100 : Double.parseDouble(text);
    } catch (NumberFormatException error) {
      throw new BuildError(place + ": \"" + text + "\" is not a number");
    }
  }

  private static String number(double value) {
    return String.format(Locale.ROOT, "%.4f", value).replaceAll("\\.?0+$", "");
  }

  private static String write(String pattern, double... values) {
    Object[] texts = new Object[values.length];
    for (int index = 0; index < values.length; index++) texts[index] = number(values[index]);
    return String.format(pattern, texts);
  }
}
