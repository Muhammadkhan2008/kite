package com.example.demo;

import android.app.Activity;
import android.os.Bundle;
import android.view.View;
import android.widget.EditText;
import android.widget.TextView;
import java.util.List;
import java.util.stream.Collectors;

public class MainActivity extends Activity {
  record Person(String name, int age) {}

  private int count;

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    setContentView(R.layout.main);
    String text = List.of(new Person("A", 1), new Person("B", 2)).stream().map(Person::name).collect(Collectors.joining(", "));
    ((TextView) findViewById(R.id.count)).setText(text + " " + BuildConfig.VERSION_NAME);
  }

  public void go(View view) {
    String name = ((EditText) findViewById(R.id.name)).getText().toString();
    ((TextView) findViewById(R.id.count)).setText(getString(R.string.format, name, ++count));
  }
}
