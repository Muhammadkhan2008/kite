package kite.apk;

import java.io.IOException;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Tells what a page uses that the WebView of older phones does not have. The
 * app works on the phone that made it and stays empty on another one.
 */
final class OldPhones {

  /** Phones with Android 11 left the factory with this one. */
  private static final int OLD = 83;
  private static final Map<Pattern, String> NEWER = new LinkedHashMap<>();

  static {
    script("\\.replaceChildren\\(", "replaceChildren()", 86);
    script("\\.replaceAll\\(", "replaceAll()", 85);
    script("(?:\\|\\||&&|\\?\\?)=", "||=, &&= or ??=", 85);
    script("\\bcrypto\\.randomUUID\\(", "crypto.randomUUID()", 92);
    script("[\\w)\\]]\\.at\\(", "at()", 92);
    script("\\bObject\\.hasOwn\\(", "Object.hasOwn()", 93);
    script("\\bstructuredClone\\(", "structuredClone()", 98);
    script("\\.findLast(?:Index)?\\(", "findLast()", 97);
    script("\\.to(?:Sorted|Reversed|Spliced)\\(", "toSorted() and the like", 110);
    style("[{;\\s]inset\\s*:", "inset", 87);
    style("[{;\\s]aspect-ratio\\s*:", "aspect-ratio", 88);
    style(":has\\(", ":has()", 105);
  }

  private OldPhones() {}

  static void look(Path web) throws IOException {
    Map<String, String> found = new LinkedHashMap<>();
    for (Path file : Disk.list(web, ".js", ".mjs", ".css", ".html")) {
      String name = file.getFileName().toString();
      if (name.contains(".min.")) continue;
      String text = Disk.read(file);
      for (Map.Entry<Pattern, String> feature : NEWER.entrySet()) {
        if (found.containsKey(feature.getValue())) continue;
        boolean style = feature.getKey().flags() == Pattern.CASE_INSENSITIVE;
        if (style ? name.endsWith("js") : name.endsWith(".css")) continue;
        Matcher use = feature.getKey().matcher(text);
        if (!use.find()) continue;
        long line = text.substring(0, use.start()).lines().count();
        found.put(feature.getValue(), web.relativize(file) + ":" + Math.max(1, line));
      }
    }
    if (found.isEmpty()) return;
    Main.say(
      "Older phones: a WebView " + OLD + ", as on many phones with Android 11, does not know what is used here. " +
      "Write it in another way if the app must work there:"
    );
    found.forEach((feature, place) -> Main.say("  " + place + "  " + feature));
  }

  private static void script(String pattern, String name, int since) {
    NEWER.put(Pattern.compile(pattern), name + " needs WebView " + since);
  }

  private static void style(String pattern, String name, int since) {
    NEWER.put(Pattern.compile(pattern, Pattern.CASE_INSENSITIVE), name + " in CSS needs WebView " + since);
  }
}
