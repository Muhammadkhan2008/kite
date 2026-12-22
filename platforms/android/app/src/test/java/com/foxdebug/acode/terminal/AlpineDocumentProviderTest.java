package com.foxdebug.acode.terminal;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import android.app.Application;
import android.content.Context;
import android.database.Cursor;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.nio.file.Files;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 29, application = Application.class)
public class AlpineDocumentProviderTest {

  private final Context context = RuntimeEnvironment.getApplication();
  private AlpineDocumentProvider provider;
  private File home;
  private File secret;

  @Before
  public void setUp() throws Exception {
    provider = PublicStorage.documents(context);
    home = new File(context.getFilesDir(), "public");
    new File(home, "project/src").mkdirs();
    new File(home, "project/src/App.js").createNewFile();
    new File(home, "project-2").mkdirs();
    secret = new File(context.getFilesDir(), "axs-key");
    secret.createNewFile();
  }

  @Test
  public void givesNothingButTheUsersFiles() throws Exception {
    String project = new File(home, "project").getPath();
    Files.createSymbolicLink(new File(home, "project/key").toPath(), secret.toPath());
    for (String id : new String[] {
      secret.getPath(),
      project + "/../../axs-key",
      project + "/key",
      context.getFilesDir().getPath(),
    }) {
      assertThrows(FileNotFoundException.class, () -> provider.openDocument(id, "r", null));
      assertThrows(FileNotFoundException.class, () -> provider.queryDocument(id, null));
    }
    assertThrows(FileNotFoundException.class, () -> provider.deleteDocument(secret.getPath()));
    assertThrows(FileNotFoundException.class, () -> provider.deleteDocument(home.getPath()));
    assertThrows(
      FileNotFoundException.class,
      () -> provider.createDocument(project, "text/plain", "../../init-alpine.sh")
    );
    assertTrue(provider.isChildDocument(project, project + "/src/App.js"));
    assertFalse(provider.isChildDocument(project, project + "-2"));
    assertFalse(provider.isChildDocument(project, project + "/../project-2"));
    assertTrue(secret.exists());
  }

  @Test
  public void deletesAFolderWithItsFilesButNotWhatALinkLeadsTo() throws Exception {
    File project = new File(home, "project");
    Files.createSymbolicLink(new File(project, "other").toPath(), new File(home, "project-2").toPath());
    Files.createSymbolicLink(new File(home, "outside").toPath(), context.getFilesDir().toPath());
    new File(home, "project-2/keep.txt").createNewFile();
    provider.deleteDocument(project.getPath());
    provider.deleteDocument(new File(home, "outside").getPath());
    assertArrayEquals(new String[] { "project-2" }, home.list());
    assertTrue(new File(home, "project-2/keep.txt").exists());
    assertTrue(secret.exists());
  }

  @Test
  public void namesASecondFileLikeTheFirst() throws Exception {
    String project = new File(home, "project").getPath();
    String[] names = { "notes.txt", "notes (2).txt", "notes (3).txt" };
    for (String name : names) {
      assertEquals(project + "/" + name, provider.createDocument(project, "text/plain", "notes.txt"));
    }
    provider.createDocument(project, "text/plain", ".env");
    assertEquals(project + "/.env (2)", provider.createDocument(project, "text/plain", ".env"));
  }

  @Test
  public void searchesWithoutFollowingLinks() throws IOException {
    Files.createSymbolicLink(new File(home, "project/up").toPath(), home.toPath());
    try (Cursor found = provider.querySearchDocuments(home.getPath(), "APP", null)) {
      assertEquals(1, found.getCount());
    }
  }
}
