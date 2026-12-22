package com.foxdebug.acode.file;

import static org.junit.Assert.assertEquals;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.attribute.FileTime;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class ModifiedTimeTest {

  @Rule
  public TemporaryFolder folder = new TemporaryFolder();

  @Test
  public void tellsChangesWithinOneSecondApart() throws Exception {
    File file = folder.newFile("app.js");
    Files.setLastModifiedTime(file.toPath(), FileTime.fromMillis(1700000000123L));
    assertEquals(1700000000123L, ModifiedTime.of(file));
    Files.setLastModifiedTime(file.toPath(), FileTime.fromMillis(1700000000456L));
    assertEquals(1700000000456L, ModifiedTime.of(file));
  }

  @Test
  public void isZeroForAMissingFile() {
    assertEquals(0L, ModifiedTime.of(new File(folder.getRoot(), "none")));
  }
}
