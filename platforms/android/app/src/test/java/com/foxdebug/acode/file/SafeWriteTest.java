package com.foxdebug.acode.file;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.junit.Test;

public class SafeWriteTest {

  @Test
  public void replacesLongerAndShorterContent() throws Exception {
    File file = File.createTempFile("kite", ".txt");
    SafeWrite.replace(file, bytes("a long first version"));
    SafeWrite.replace(file, bytes("short"));
    assertEquals("short", new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8));
    SafeWrite.replace(file, new byte[0]);
    assertEquals(0, file.length());
    assertTrue(file.delete());
  }

  @Test
  public void keepsTheOldContentWhenThePhoneIsFull() throws Exception {
    Disk disk = new Disk(bytes("my work"), 10);
    try {
      SafeWrite.replace(disk, bytes("my work and a lot more"));
      fail("a full phone was reported as saved");
    } catch (SafeWrite.NoSpaceException expected) {
      assertEquals("No space left on device", expected.getMessage());
    }
    assertArrayEquals(bytes("my work"), disk.content);
  }

  @Test
  public void passesOtherErrorsOnAndStillKeepsTheContent() throws Exception {
    Disk disk = new Disk(bytes("my work"), 10);
    disk.error = "EIO (I/O error)";
    try {
      SafeWrite.replace(disk, bytes("my work and a lot more"));
      fail("a failed write was reported as saved");
    } catch (IOException expected) {
      assertEquals("EIO (I/O error)", expected.getMessage());
    }
    assertArrayEquals(bytes("my work"), disk.content);
  }

  private static byte[] bytes(String text) {
    return text.getBytes(StandardCharsets.UTF_8);
  }

  /** One file on a disk with room for `room` bytes. */
  private static class Disk implements SafeWrite.Target {
    byte[] content;
    String error = "write failed: ENOSPC (No space left on device)";
    final int room;

    Disk(byte[] content, int room) {
      this.content = content;
      this.room = room;
    }

    @Override
    public InputStream read() {
      return new ByteArrayInputStream(content);
    }

    @Override
    public OutputStream write() {
      content = new byte[0];
      return new ByteArrayOutputStream() {
        @Override
        public void write(byte[] data) throws IOException {
          write(data, 0, Math.min(data.length, room));
          content = toByteArray();
          if (data.length > room) throw new IOException(error);
        }
      };
    }
  }
}
