package com.foxdebug.acode.terminal;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.ProviderInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import java.io.FileNotFoundException;
import org.robolectric.Robolectric;

/**
 * Kite's document provider behind the content resolver. Robolectric asks in a
 * way that documents do not answer since Android 8.
 */
public class PublicStorage extends ContentProvider {

  private static AlpineDocumentProvider documents;

  /** @return its authority */
  public static String open(Context context) {
    ProviderInfo info = new ProviderInfo();
    info.authority = context.getPackageName() + ".documents";
    info.exported = true;
    info.grantUriPermissions = true;
    info.readPermission = "android.permission.MANAGE_DOCUMENTS";
    info.writePermission = info.readPermission;
    documents = Robolectric.buildContentProvider(AlpineDocumentProvider.class).create(info).get();
    Robolectric.buildContentProvider(PublicStorage.class).create(info);
    return info.authority;
  }

  static AlpineDocumentProvider documents(Context context) {
    open(context);
    return documents;
  }

  @Override
  public boolean onCreate() {
    return true;
  }

  @Override
  public Cursor query(Uri uri, String[] columns, String where, String[] values, String order) {
    return documents.query(uri, columns, null, null);
  }

  @Override
  public Bundle call(String method, String argument, Bundle extras) {
    return documents.call(method, argument, extras);
  }

  @Override
  public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
    return documents.openFile(uri, mode);
  }

  @Override
  public String getType(Uri uri) {
    return documents.getType(uri);
  }

  @Override
  public Uri insert(Uri uri, ContentValues values) {
    throw new UnsupportedOperationException();
  }

  @Override
  public int delete(Uri uri, String where, String[] values) {
    throw new UnsupportedOperationException();
  }

  @Override
  public int update(Uri uri, ContentValues values, String where, String[] arguments) {
    throw new UnsupportedOperationException();
  }
}
