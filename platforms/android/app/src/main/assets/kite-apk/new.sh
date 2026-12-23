# Starts a project: new.sh <web|java|kotlin> <folder>. Read by kite-apk.
KIND="$1"
FOLDER="$2"
case "$KIND" in web | java | kotlin) ;; *) fail "try: kite-apk new web my-app (or java, kotlin)" ;; esac
[ -n "$FOLDER" ] || fail "it needs a folder name: kite-apk new $KIND my-app"
[ -e "$FOLDER" ] && [ -n "$(ls -A "$FOLDER" 2>/dev/null)" ] && fail "$FOLDER already exists and is not empty"
mkdir -p "$FOLDER" || fail "$FOLDER could not be made"

NAME=$(basename "$(cd "$FOLDER" && pwd)")
LABEL=$(printf '%s' "$NAME" | tr '_-' '  ' | sed 's/["\\&<>]//g')
WORD=$(printf '%s' "$NAME" | tr 'A-Z' 'a-z' | tr -cd 'a-z0-9')
case "$WORD" in [a-z]*) ;; *) WORD="app$WORD" ;; esac
ID="com.example.$WORD"

put() {
    mkdir -p "$(dirname "$FOLDER/$1")" && cat > "$FOLDER/$1" || fail "$FOLDER/$1 could not be written"
}

web() {
    put kite-app.json <<JSON
{
  "name": "$LABEL",
  "id": "$ID",
  "version": "1.0.0",
  "versionCode": 1,
  "web": ".",
  "icon": "icon.svg",
  "iconColor": "#0f766e",
  "color": "#ffffff",
  "orientation": "any",
  "permissions": ["INTERNET"]
}
JSON
    put icon.svg <<'SVG'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
  <path fill="#ffffff" d="M24 4 42 24 24 44 6 24z"/>
  <path fill="#0f766e" d="M24 4v40M6 24h36" stroke="#0f766e" stroke-width="2"/>
</svg>
SVG
    put index.html <<HTML
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>$LABEL</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <main>
    <h1>$LABEL</h1>
    <button id="add">Tapped <span id="count">0</span> times</button>
  </main>
  <script type="module" src="app.js"></script>
</body>
</html>
HTML
    put style.css <<'CSS'
body { margin: 0; font: 18px/1.5 system-ui, sans-serif; color: #12302d; }
main { display: grid; place-content: center; gap: 16px; min-height: 100vh; text-align: center; }
button { font: inherit; padding: 14px 24px; border: 0; border-radius: 12px; background: #0f766e; color: #fff; }
CSS
    put app.js <<'JS'
const count = document.querySelector("#count");
count.textContent = localStorage.getItem("count") || "0";
document.querySelector("#add").addEventListener("click", () => {
  count.textContent = Number(count.textContent) + 1;
  localStorage.setItem("count", count.textContent);
});
JS
}

native() {
    put AndroidManifest.xml <<XML
<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="$ID" android:versionCode="1" android:versionName="1.0.0">
    <uses-sdk android:minSdkVersion="26" android:targetSdkVersion="36" />
    <application android:label="@string/app_name" android:icon="@drawable/icon"
        android:theme="@style/App" android:supportsRtl="true">
        <activity android:name=".MainActivity" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
XML
    put res/values/app.xml <<XML
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">$LABEL</string>
    <string name="tapped">Tapped %1\$d times</string>
    <color name="brand">#0f766e</color>
    <style name="App" parent="@android:style/Theme.Material.Light.NoActionBar">
        <item name="android:colorPrimary">@color/brand</item>
        <item name="android:colorAccent">@color/brand</item>
    </style>
</resources>
XML
    put res/drawable/icon.xml <<'XML'
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="48dp" android:height="48dp" android:viewportWidth="48" android:viewportHeight="48">
    <path android:fillColor="@color/brand" android:pathData="M24,2L46,24L24,46L2,24z" />
</vector>
XML
    put res/layout/main.xml <<'XML'
<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent" android:layout_height="match_parent"
    android:gravity="center" android:orientation="vertical" android:fitsSystemWindows="true">
    <TextView android:layout_width="wrap_content" android:layout_height="wrap_content"
        android:text="@string/app_name" android:textSize="28sp" />
    <Button android:id="@+id/add" android:layout_width="wrap_content"
        android:layout_height="wrap_content" android:layout_marginTop="16dp" />
</LinearLayout>
XML
    local path="${ID//.//}"
    if [ "$KIND" = java ]; then
        put "java/$path/MainActivity.java" <<JAVA
package $ID;

import android.app.Activity;
import android.os.Bundle;
import android.widget.Button;

public class MainActivity extends Activity {

  private int count;

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    setContentView(R.layout.main);
    Button add = findViewById(R.id.add);
    add.setText(getString(R.string.tapped, count));
    add.setOnClickListener(view -> add.setText(getString(R.string.tapped, ++count)));
  }
}
JAVA
    else
        put "java/$path/MainActivity.kt" <<KOTLIN
package $ID

import android.app.Activity
import android.os.Bundle
import android.widget.Button

class MainActivity : Activity() {
    private var count = 0

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        setContentView(R.layout.main)
        val add = findViewById<Button>(R.id.add)
        add.text = getString(R.string.tapped, count)
        add.setOnClickListener { add.text = getString(R.string.tapped, ++count) }
    }
}
KOTLIN
    fi
}

if [ "$KIND" = web ]; then web; else native; fi
echo "Made $FOLDER ($LABEL, $ID)."
echo "Next: kite-apk build $FOLDER"
