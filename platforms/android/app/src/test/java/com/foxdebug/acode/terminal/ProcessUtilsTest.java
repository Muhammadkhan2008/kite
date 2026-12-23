package com.foxdebug.acode.terminal;

import static org.junit.Assert.assertEquals;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import org.junit.Test;

public class ProcessUtilsTest {

  /** Without the id, Stop would end the shell and leave its programs running. */
  @Test
  public void knowsTheIdOfARunningCommand() throws Exception {
    Process process = new ProcessBuilder("sh", "-c", "echo $$; sleep 5").start();
    try (
      BufferedReader out = new BufferedReader(
        new InputStreamReader(process.getInputStream())
      )
    ) {
      assertEquals(out.readLine(), String.valueOf(ProcessUtils.getPid(process)));
    } finally {
      process.destroy();
    }
  }
}
