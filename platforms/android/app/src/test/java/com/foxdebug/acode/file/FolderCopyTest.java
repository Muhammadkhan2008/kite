package com.foxdebug.acode.file;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.fail;

import android.app.Application;
import android.content.Context;
import android.net.Uri;
import android.webkit.MimeTypeMap;
import com.foxdebug.acode.terminal.PublicStorage;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowMimeTypeMap;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 29, application = Application.class)
public class FolderCopyTest {

  private static final String NAME = "aterm_backup.tar";
  private final Context context = RuntimeEnvironment.getApplication();
  private File folder;
  private File source;

  @Before
  public void setUp() throws Exception {
    ShadowMimeTypeMap types = Shadows.shadowOf(MimeTypeMap.getSingleton());
    types.addExtensionMimeTypeMapping("tar", "application/x-tar");
    folder = new File(context.getFilesDir(), "public/My Backups");
    folder.mkdirs();
    source = new File(context.getFilesDir(), NAME);
    write(source, "all of Linux");
  }

  @Test
  public void copiesUnderExactlyTheGivenName() throws Exception {
    copyTo(Uri.fromFile(folder).toString());
    assertArrayEquals(new String[] { NAME }, folder.list());
    assertEquals("all of Linux", read(new File(folder, NAME)));
  }

  @Test
  public void copiesIntoAFolderInsideAPickedOne() throws Exception {
    copyTo(tree());
    assertArrayEquals(new String[] { NAME }, folder.list());
    write(source, "newer");
    copyTo(tree());
    assertArrayEquals(new String[] { NAME }, folder.list());
    assertEquals("newer", read(new File(folder, NAME)));
  }

  @Test
  public void keepsTheOlderCopyWhenTheNewOneFails() throws Exception {
    write(new File(folder, NAME), "older");
    // Its content cannot be read, as after a full disk or a lost card.
    source.delete();
    source.mkdir();
    for (String place : new String[] { Uri.fromFile(folder).toString(), tree() }) {
      try {
        copyTo(place);
        fail("a failed copy was reported as done");
      } catch (IOException expected) {
        assertArrayEquals(new String[] { NAME }, folder.list());
        assertEquals("older", read(new File(folder, NAME)));
      }
    }
  }

  private void copyTo(String place) throws IOException {
    FolderCopy.copy(context, Uri.fromFile(source).toString(), place, NAME);
  }

  /** The address of the folder in Kite's own storage, as the file browser gives it. */
  private String tree() {
    String authority = PublicStorage.open(context);
    String root = folder.getParentFile().getAbsolutePath();
    return "content://" + authority + "/tree/" + Uri.encode(root) + "::" + folder.getAbsolutePath();
  }

  private static void write(File file, String text) throws IOException {
    Files.write(file.toPath(), text.getBytes(StandardCharsets.UTF_8));
  }

  private static String read(File file) throws IOException {
    return new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8);
  }
}
