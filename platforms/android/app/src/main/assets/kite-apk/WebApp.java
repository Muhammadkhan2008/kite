package kite.apk;

import com.reandroid.json.JSONArray;
import com.reandroid.json.JSONException;
import com.reandroid.json.JSONObject;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** A folder with index.html as an app: the page runs in Android's WebView. */
final class WebApp {

  private static final String SETTINGS = "kite-app.json";
  private static final Set<String> NOT_IN_APP = Set.of("node_modules", "build", SETTINGS);

  private final Project project;
  private final Path work;

  WebApp(Project project, Path work) {
    this.project = project;
    this.work = work;
  }

  void read() throws Exception {
    Path file = project.root.resolve(SETTINGS);
    if (!Files.exists(file)) writeSettings(file);
    JSONObject settings;
    try {
      settings = new JSONObject(Disk.read(file));
    } catch (JSONException error) {
      throw new BuildError(SETTINGS + " is not valid JSON: " + error.getMessage());
    }
    project.name = text(settings, "name", null);
    project.id = text(settings, "id", null);
    project.namespace = project.id;
    project.versionName = text(settings, "version", project.versionName);
    project.versionCode = settings.optInt("versionCode", 1);
    Path web = project.root.resolve(text(settings, "web", ".")).normalize();
    if (!web.startsWith(project.root)) throw new BuildError(SETTINGS + ": \"web\" is outside the project");
    if (!Files.isRegularFile(web.resolve("index.html"))) {
      throw new BuildError("there is no index.html in " + web);
    }
    String color = text(settings, "color", "#ffffff");
    if (!color.matches("#[0-9a-fA-F]{6}")) throw new BuildError(SETTINGS + ": \"color\" is not like #1f6feb");
    Path assets = work.resolve("web");
    Disk.copyAll(web, assets.resolve("www"), path -> isPartOfApp(web, path));
    OldPhones.look(assets.resolve("www"));
    project.assets.add(assets);
    project.resources.add(work.resolve("res"));
    writeResources(settings, color);
    writeManifest(settings);
    Disk.write(
      work.resolve("java/" + project.id.replace('.', '/') + "/MainActivity.java"),
      Disk.read(Main.tool("MainActivity.java.txt").toPath())
        .replace("APP_PACKAGE", project.id)
        .replace("0xffffffff", "0xff" + color.substring(1))
    );
  }

  /** The id is chosen once and kept: another id would be another app. */
  private void writeSettings(Path file) throws IOException {
    String folder = "";
    for (String place : List.of("", "dist", "www", "public", "build")) {
      if (Files.isRegularFile(project.root.resolve(place).resolve("index.html"))) {
        folder = place;
        break;
      }
    }
    if (folder.isEmpty() && !Files.isRegularFile(project.root.resolve("index.html"))) {
      throw new BuildError(
        "no AndroidManifest.xml and no index.html in " + project.root +
        ".\nStart a new app with: kite-apk new web my-app"
      );
    }
    String name = project.root.getFileName().toString();
    String word = name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
    if (word.isEmpty() || Character.isDigit(word.charAt(0))) word = "app" + word;
    Disk.write(
      file,
      "{\n  \"name\": " + JSONObject.quote(name) + ",\n  \"id\": \"com.example." + word + "\",\n" +
      "  \"version\": \"1.0.0\",\n  \"versionCode\": 1,\n  \"web\": \"" + (folder.isEmpty() ? "." : folder) +
      "\",\n  \"color\": \"#ffffff\",\n  \"permissions\": [\"INTERNET\"]\n}\n"
    );
    Main.say("Settings made " + SETTINGS + ": name, id, version, icon and colour of the app");
  }

  private void writeResources(JSONObject settings, String color) throws Exception {
    Path res = work.resolve("res");
    Disk.write(
      res.resolve("values/app.xml"),
      "<resources><string name=\"app_name\">" + escape(project.name) + "</string>" +
      "<color name=\"background\">" + color + "</color>" +
      "<style name=\"App\" parent=\"@android:style/Theme.Material.Light.NoActionBar\">" +
      "<item name=\"android:windowBackground\">@color/background</item></style></resources>"
    );
    Disk.write(
      res.resolve("values-night/app.xml"),
      "<resources><style name=\"App\" parent=\"@android:style/Theme.Material.NoActionBar\">" +
      "<item name=\"android:windowBackground\">@color/background</item></style></resources>"
    );
    String icon = text(settings, "icon", "");
    String front = "@drawable/icon";
    if (icon.isEmpty()) {
      Disk.write(res.resolve("drawable/icon.xml"), SvgIcon.LETTERLESS);
    } else {
      Path file = project.root.resolve(icon);
      if (!Files.isRegularFile(file)) throw new BuildError(SETTINGS + ": there is no icon " + icon);
      String ending = icon.replaceAll(".*\\.", "").toLowerCase(Locale.ROOT);
      if (ending.equals("svg")) Disk.write(res.resolve("drawable/icon.xml"), new SvgIcon(file, icon).toVector());
      else if (Set.of("png", "webp", "jpg").contains(ending)) {
        Disk.copy(file, res.resolve("drawable-nodpi/icon." + ending));
      } else throw new BuildError(SETTINGS + ": the icon must be a png, webp, jpg or svg file");
    }
    String background = text(settings, "iconColor", color);
    if (!background.matches("#[0-9a-fA-F]{6}")) throw new BuildError(SETTINGS + ": \"iconColor\" is not like #1f6feb");
    Disk.write(
      res.resolve("mipmap-anydpi/ic_launcher.xml"),
      "<adaptive-icon xmlns:android=\"" + Xml.ANDROID + "\"><background><color android:color=\"" + background +
      "\"/></background><foreground><inset android:drawable=\"" + front + "\" android:inset=\"18%\"/></foreground></adaptive-icon>"
    );
  }

  private void writeManifest(JSONObject settings) throws IOException {
    StringBuilder text = new StringBuilder("<manifest xmlns:android=\"" + Xml.ANDROID + "\">");
    JSONArray permissions = settings.optJSONArray("permissions");
    for (int index = 0; permissions != null && index < permissions.length(); index++) {
      String name = permissions.getString(index);
      if (!name.matches("[\\w.]+")) throw new BuildError(SETTINGS + ": \"" + name + "\" is not a permission");
      text.append("<uses-permission android:name=\"");
      text.append(name.contains(".") ? name : "android.permission." + name).append("\"/>");
    }
    String orientation = text(settings, "orientation", "any");
    if (!Set.of("any", "portrait", "landscape").contains(orientation)) {
      throw new BuildError(SETTINGS + ": \"orientation\" is any, portrait or landscape");
    }
    text.append(
      "<application android:label=\"@string/app_name\" android:icon=\"@mipmap/ic_launcher\" " +
      "android:theme=\"@style/App\" android:supportsRtl=\"true\" android:enableOnBackInvokedCallback=\"false\">" +
      "<activity android:name=\".MainActivity\" android:exported=\"true\" android:launchMode=\"singleTask\" " +
      "android:windowSoftInputMode=\"adjustResize\" android:screenOrientation=\"" +
      (orientation.equals("any") ? "unspecified" : orientation) + "\" android:configChanges=\"" +
      "orientation|screenSize|smallestScreenSize|screenLayout|keyboard|keyboardHidden|uiMode|density|locale|layoutDirection\">" +
      "<intent-filter><action android:name=\"android.intent.action.MAIN\"/>" +
      "<category android:name=\"android.intent.category.LAUNCHER\"/></intent-filter></activity></application></manifest>"
    );
    project.manifest = work.resolve("AndroidManifest.xml");
    Disk.write(project.manifest, text.toString());
  }

  private boolean isPartOfApp(Path web, Path path) {
    String name = path.getFileName().toString();
    return !name.startsWith(".") && !name.endsWith(".apk") &&
      !(path.getParent().equals(web) && NOT_IN_APP.contains(name));
  }

  private static String text(JSONObject settings, String key, String otherwise) {
    String value = settings.optString(key, "").trim();
    if (!value.isEmpty()) return value;
    if (otherwise == null) throw new BuildError(SETTINGS + " needs \"" + key + "\"");
    return otherwise;
  }

  private static String escape(String text) {
    return "\"" + text.replace("\\", "\\\\").replace("\"", "\\\"").replace("&", "&amp;").replace("<", "&lt;") + "\"";
  }
}
