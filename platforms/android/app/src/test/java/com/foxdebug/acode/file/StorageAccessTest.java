package com.foxdebug.acode.file;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class StorageAccessTest {

  @Test
  public void allFilesAccessIsEnoughOnEveryAndroid() {
    for (int sdk : new int[] { 30, 32, 33, 34, 36 }) {
      assertTrue("Android API " + sdk, StorageAccess.allows(sdk, true, false));
    }
  }

  @Test
  public void theOldPermissionCountsOnlyWhereAndroidGivesIt() {
    assertTrue(StorageAccess.allows(29, false, true));
    assertTrue(StorageAccess.allows(32, false, true));
    assertFalse(StorageAccess.allows(29, false, false));
    assertFalse(StorageAccess.allows(33, false, true));
    assertFalse(StorageAccess.allows(34, false, false));
  }
}
