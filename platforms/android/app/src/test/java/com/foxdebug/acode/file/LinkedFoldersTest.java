package com.foxdebug.acode.file;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.app.Application;
import android.net.Uri;
import com.foxdebug.acode.runtime.Preferences;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import org.json.JSONArray;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

/** Projects in Kite's Linux are full of links, above all in node_modules and venv. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 29, application = Application.class)
public class LinkedFoldersTest {

  @Rule
  public final TemporaryFolder disk = new TemporaryFolder();

  private LocalFilesystem files;
  private File project;

  @Before
  public void setUp() throws Exception {
    project = disk.newFolder("project");
    write("project/packages/ui/index.js", "my own code");
    write("project/run.sh", "echo hi");
    assertTrue(new File(project, "run.sh").setExecutable(true));
    disk.newFolder("project", "node_modules");
    link("project/node_modules/ui", "../packages/ui");
    files = new LocalFilesystem("root", RuntimeEnvironment.getApplication(),
      null, new File("/"), new Preferences());
  }

  @Test
  public void deletingAFolderLeavesWhatItsLinksPointTo() throws Exception {
    files.recursiveRemoveFileAtLocalURL(url("project/node_modules"));
    assertFalse(new File(project, "node_modules").exists());
    assertEquals("my own code", read("project/packages/ui/index.js"));
  }

  @Test
  public void deletingALinkLeavesItsFolder() throws Exception {
    files.recursiveRemoveFileAtLocalURL(url("project/node_modules/ui"));
    assertArrayEquals(new String[0], new File(project, "node_modules").list());
    assertEquals("my own code", read("project/packages/ui/index.js"));
  }

  @Test
  public void aLinkToNothingCanBeSeenAndDeleted() throws Exception {
    link("project/gone", "/usr/bin/nothing-here");
    assertTrue(files.exists(url("project/gone")));
    assertTrue(files.removeFileAtLocalURL(url("project/gone")));
    assertFalse(Files.isSymbolicLink(path("project/gone")));
  }

  @Test
  public void aWriteProtectedFolderCanBeDeleted() throws Exception {
    File module = disk.newFolder("project", "go", "mod");
    write("project/go/mod/a.go", "package a");
    assertTrue(module.setWritable(false));
    files.recursiveRemoveFileAtLocalURL(url("project/go"));
    assertFalse(new File(project, "go").exists());
  }

  @Test(timeout = 20000)
  public void aCopyHasTheSameLinksAndPrograms() throws Exception {
    link("project/itself", ".");
    link("project/python3", "/usr/bin/nothing-here");
    disk.newFolder("copies");
    files.copyFileToURL(url("copies"), "", files, url("project"), false);
    assertEquals("my own code", read("copies/project/node_modules/ui/index.js"));
    assertEquals(Paths.get("../packages/ui"), target("copies/project/node_modules/ui"));
    assertEquals(Paths.get("."), target("copies/project/itself"));
    assertEquals(Paths.get("/usr/bin/nothing-here"), target("copies/project/python3"));
    assertTrue(new File(disk.getRoot(), "copies/project/run.sh").canExecute());
    assertFalse(new File(disk.getRoot(), "copies/project/packages/ui/index.js").canExecute());
  }

  @Test(timeout = 20000)
  public void storageWithoutLinksGetsTheContentOnce() throws Exception {
    link("project/itself", ".");
    link("project/python3", "/usr/bin/nothing-here");
    disk.newFolder("card");
    FolderFiles copy = new FolderFiles() {
      @Override
      boolean linkAgain(File link, File target) {
        return false;
      }
    };
    copy.copy(project, new File(disk.getRoot(), "card/project"));
    assertEquals("my own code", read("card/project/node_modules/ui/index.js"));
    assertFalse(Files.isSymbolicLink(path("card/project/node_modules/ui")));
    assertFalse(new File(disk.getRoot(), "card/project/python3").exists());
    assertEquals("echo hi", read("card/project/itself/run.sh"));
    assertFalse(new File(disk.getRoot(), "card/project/itself/itself").exists());
  }

  @Test
  public void aFolderThatCannotBeCopiedLeavesNothingHalf() throws Exception {
    disk.newFolder("copies");
    FolderFiles copy = new FolderFiles() {
      @Override
      void copyFile(File from, File to) throws IOException {
        if (from.getName().equals("run.sh")) throw new IOException("No space left on device");
        super.copyFile(from, to);
      }
    };
    try {
      copy.copy(project, new File(disk.getRoot(), "copies/project"));
    } catch (IOException expected) {
      assertEquals("No space left on device", expected.getMessage());
    }
    assertArrayEquals(new String[0], new File(disk.getRoot(), "copies").list());
    assertEquals("my own code", read("project/packages/ui/index.js"));
  }

  @Test
  public void theListTellsWhichEntriesAreLinks() throws Exception {
    JSONArray entries = files.readEntriesAtLocalURL(url("project/node_modules"));
    assertTrue(entries.getJSONObject(0).getBoolean("isLink"));
    assertTrue(entries.getJSONObject(0).getBoolean("isDirectory"));
    assertFalse(files.readEntriesAtLocalURL(url("project/packages")).getJSONObject(0)
      .getBoolean("isLink"));
  }

  private LocalFilesystemURL url(String name) {
    return files.toLocalUri(Uri.fromFile(new File(disk.getRoot(), name)));
  }

  private Path path(String name) {
    return disk.getRoot().toPath().resolve(name);
  }

  private Path target(String name) throws IOException {
    return Files.readSymbolicLink(path(name));
  }

  private void link(String name, String target) throws IOException {
    Files.createSymbolicLink(path(name), Paths.get(target));
  }

  private void write(String name, String text) throws IOException {
    Files.createDirectories(path(name).getParent());
    Files.write(path(name), text.getBytes(StandardCharsets.UTF_8));
  }

  private String read(String name) throws IOException {
    return new String(Files.readAllBytes(path(name)), StandardCharsets.UTF_8);
  }
}
