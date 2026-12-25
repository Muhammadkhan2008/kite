package com.foxdebug.acode.file;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;

import android.app.Application;
import android.net.Uri;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Paths;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

/** A project from someone else can hold links with harmless names. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 29, application = Application.class)
public class RealPlaceTest {

  @Rule
  public final TemporaryFolder disk = new TemporaryFolder();

  private File project;

  @Before
  public void setUp() throws Exception {
    project = disk.newFolder("my project");
    disk.newFolder("my project", "src");
    disk.newFolder(".ssh");
    assertEquals(true, disk.newFile(".ssh/id_rsa").exists());
    assertEquals(true, disk.newFile("my project/src/a b#1.js").exists());
  }

  @Test
  public void anOrdinaryFileIsWhereItSeems() throws Exception {
    assertEquals("src/a b#1.js", placeOf("src/a b#1.js"));
    assertEquals("", RealPlace.of(url(project), url(project)));
  }

  @Test
  public void aFileThatIsNotThereYetToo() throws Exception {
    assertEquals("new/folder/page.html", placeOf("new/folder/page.html"));
  }

  @Test
  public void aLinkInTheProjectIsWhereItLeads() throws Exception {
    link("lib", "src");
    assertEquals("src/a b#1.js", placeOf("lib/a b#1.js"));
  }

  @Test
  public void aLinkToTheUsersKeysLeadsOut() throws Exception {
    link("notes.txt", "../.ssh/id_rsa");
    link("docs", "../.ssh");
    assertEquals("../.ssh/id_rsa", placeOf("notes.txt"));
    assertEquals("../.ssh/id_rsa", placeOf("docs/id_rsa"));
    assertEquals("../.ssh/authorized_keys", placeOf("docs/authorized_keys"));
  }

  @Test
  public void aLinkToNothingIsRefused() throws Exception {
    // Writing to it would make the file it leads to.
    link("todo.txt", "../.ssh/authorized_keys");
    link("logs", "../nowhere");
    assertThrows(IOException.class, () -> placeOf("todo.txt"));
    assertThrows(IOException.class, () -> placeOf("logs/today.txt"));
  }

  @Test
  public void aHardLinkOfKitesLinuxIsAnOrdinaryFile() throws Exception {
    // proot keeps the content of hard links in a file of its own beside them.
    disk.newFolder("store");
    disk.newFile("store/.l2s.index.js0001.0002");
    link("src/index.js", "../../store/.l2s.index.js0001.0002");
    assertEquals("src/index.js", placeOf("src/index.js"));
  }

  @Test
  public void onlyFilesOfThePhoneHaveAPlace() {
    assertThrows(IOException.class, () ->
      RealPlace.of(url(project), "content://tree/a.txt")
    );
  }

  private String placeOf(String path) throws IOException {
    return RealPlace.of(url(project), url(new File(project, path)));
  }

  private void link(String name, String target) throws IOException {
    Files.createSymbolicLink(new File(project, name).toPath(), Paths.get(target));
  }

  private static String url(File file) {
    return Uri.fromFile(file).toString();
  }
}
