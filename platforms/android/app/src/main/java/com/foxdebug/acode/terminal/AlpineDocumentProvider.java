package com.foxdebug.acode.terminal;

import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.graphics.Point;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.provider.DocumentsProvider;
import android.util.Log;
import android.webkit.MimeTypeMap;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.nio.file.Files;
import java.util.Collections;
import java.util.LinkedList;
import java.util.Locale;
import com.foxdebug.acode.R;

public class AlpineDocumentProvider extends DocumentsProvider {
    
    private static final String ALL_MIME_TYPES = "*/*";

    
    // The default columns to return information about a root if no specific
    // columns are requested in a query.
    private static final String[] DEFAULT_ROOT_PROJECTION = new String[]{
        DocumentsContract.Root.COLUMN_ROOT_ID,
        DocumentsContract.Root.COLUMN_MIME_TYPES,
        DocumentsContract.Root.COLUMN_FLAGS,
        DocumentsContract.Root.COLUMN_ICON,
        DocumentsContract.Root.COLUMN_TITLE,
        DocumentsContract.Root.COLUMN_SUMMARY,
        DocumentsContract.Root.COLUMN_DOCUMENT_ID,
        DocumentsContract.Root.COLUMN_AVAILABLE_BYTES
    };
    
    // The default columns to return information about a document if no specific
    // columns are requested in a query.
    private static final String[] DEFAULT_DOCUMENT_PROJECTION = new String[]{
        DocumentsContract.Document.COLUMN_DOCUMENT_ID,
        DocumentsContract.Document.COLUMN_MIME_TYPE,
        DocumentsContract.Document.COLUMN_DISPLAY_NAME,
        DocumentsContract.Document.COLUMN_LAST_MODIFIED,
        DocumentsContract.Document.COLUMN_FLAGS,
        DocumentsContract.Document.COLUMN_SIZE
    };

    @Override
    public Cursor queryRoots(String[] projection) {
        File home = getHome();
        home.mkdirs();

        MatrixCursor result = new MatrixCursor(
            projection != null ? projection : DEFAULT_ROOT_PROJECTION
        );
        String applicationName = getApplicationLabel();

        MatrixCursor.RowBuilder row = result.newRow();
        row.add(DocumentsContract.Root.COLUMN_ROOT_ID, getDocIdForFile(home));
        row.add(DocumentsContract.Root.COLUMN_DOCUMENT_ID, getDocIdForFile(home));
        row.add(DocumentsContract.Root.COLUMN_SUMMARY, null);
        row.add(
            DocumentsContract.Root.COLUMN_FLAGS,
            DocumentsContract.Root.FLAG_SUPPORTS_CREATE | 
            DocumentsContract.Root.FLAG_SUPPORTS_SEARCH | 
            DocumentsContract.Root.FLAG_SUPPORTS_IS_CHILD
        );
        row.add(DocumentsContract.Root.COLUMN_TITLE, applicationName);
        row.add(DocumentsContract.Root.COLUMN_MIME_TYPES, ALL_MIME_TYPES);
        row.add(DocumentsContract.Root.COLUMN_AVAILABLE_BYTES, home.getFreeSpace());
        row.add(DocumentsContract.Root.COLUMN_ICON, resolveLauncherIcon());
        return result;
    }

    @Override
    public Cursor queryDocument(String documentId, String[] projection) throws FileNotFoundException {
        MatrixCursor result = new MatrixCursor(
            projection != null ? projection : DEFAULT_DOCUMENT_PROJECTION
        );
        includeFile(result, documentId, null);
        return result;
    }

    @Override
    public Cursor queryChildDocuments(
        String parentDocumentId,
        String[] projection,
        String sortOrder
    ) throws FileNotFoundException {
        MatrixCursor result = new MatrixCursor(
            projection != null ? projection : DEFAULT_DOCUMENT_PROJECTION
        );
        File parent = getFileForDocId(parentDocumentId);
        File[] files = parent.listFiles();
        if (files != null) {
            for (File file : files) {
                includeFile(result, null, file);
            }
        } else {
            Log.e("DocumentsProvider", "Unable to list files in " + parentDocumentId);
        }
        return result;
    }

    @Override
    public ParcelFileDescriptor openDocument(
        String documentId,
        String mode,
        CancellationSignal signal
    ) throws FileNotFoundException {
        File file = getFileForDocId(documentId);
        int accessMode = ParcelFileDescriptor.parseMode(mode);
        return ParcelFileDescriptor.open(file, accessMode);
    }

    @Override
    public AssetFileDescriptor openDocumentThumbnail(
        String documentId,
        Point sizeHint,
        CancellationSignal signal
    ) throws FileNotFoundException {
        File file = getFileForDocId(documentId);
        ParcelFileDescriptor pfd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
        return new AssetFileDescriptor(pfd, 0, file.length());
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public String createDocument(
        String parentDocumentId,
        String mimeType,
        String displayName
    ) throws FileNotFoundException {
        File parent = getFileForDocId(parentDocumentId);
        requireName(displayName);
        File newFile = new File(parent, displayName);
        int dot = displayName.lastIndexOf('.');
        if (dot <= 0) dot = displayName.length();
        for (int count = 2; newFile.exists(); count++) {
            newFile = new File(parent, displayName.substring(0, dot) + " (" + count + ")" + displayName.substring(dot));
        }
        try {
            boolean succeeded;
            if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mimeType)) {
                succeeded = newFile.mkdir();
            } else {
                succeeded = newFile.createNewFile();
            }
            if (!succeeded) {
                throw new FileNotFoundException("Failed to create document with id " + newFile.getAbsolutePath());
            }
        } catch (IOException e) {
            throw new FileNotFoundException("Failed to create document with id " + newFile.getAbsolutePath());
        }
        return getDocIdForFile(newFile);
    }

    @Override
    public void deleteDocument(String documentId) throws FileNotFoundException {
        if (!deleteAll(getEntryForDocId(documentId))) {
            throw new FileNotFoundException("Failed to delete document with id " + documentId);
        }
    }

    @Override
    public String renameDocument(String documentId, String displayName) throws FileNotFoundException {
        File file = getEntryForDocId(documentId);
        File parent = file.getParentFile();
        requireName(displayName);
        if (displayName.equals(file.getName())) {
            return documentId;
        }
        File target = new File(parent, displayName);
        if (target.exists()) {
            throw new FileNotFoundException("Target already exists: " + target.getAbsolutePath());
        }
        if (!file.renameTo(target)) {
            throw new FileNotFoundException("Failed to rename document with id " + documentId);
        }
        return getDocIdForFile(target);
    }

    @Override
    public String getDocumentType(String documentId) throws FileNotFoundException {
        File file = getFileForDocId(documentId);
        return getMimeType(file);
    }

    @Override
    public Cursor querySearchDocuments(
        String rootId,
        String query,
        String[] projection
    ) throws FileNotFoundException {
        MatrixCursor result = new MatrixCursor(
            projection != null ? projection : DEFAULT_DOCUMENT_PROJECTION
        );
        File parent = getFileForDocId(rootId);

        // This example implementation searches file names for the query and doesn't rank search
        // results, so we can stop as soon as we find a sufficient number of matches.  Other
        // implementations might rank results and use other data about files, rather than the file
        // name, to produce a match.
        String wanted = query.toLowerCase(Locale.ROOT);
        LinkedList<File> pending = new LinkedList<>();
        pending.add(parent);

        final int MAX_SEARCH_RESULTS = 50;
        while (!pending.isEmpty() && result.getCount() < MAX_SEARCH_RESULTS) {
            File file = pending.removeFirst();
            // A link may lead to the whole phone storage, or back to a folder above.
            if (isLink(file)) continue;
            if (file.isDirectory()) {
                File[] files = file.listFiles();
                if (files != null) {
                    Collections.addAll(pending, files);
                }
            } else if (file.getName().toLowerCase(Locale.ROOT).contains(wanted)) {
                includeFile(result, null, file);
            }
        }

        return result;
    }

    @Override
    public boolean isChildDocument(String parentDocumentId, String documentId) {
        return isInside(new File(parentDocumentId), new File(documentId));
    }

    /**
     * Add a representation of a file to a cursor.
     *
     * @param result the cursor to modify
     * @param docId  the document ID representing the desired file (may be null if given file)
     * @param file   the File object representing the desired file (may be null if given docID)
     */
    private void includeFile(MatrixCursor result, String docId, File file) throws FileNotFoundException {
        if (docId == null) {
            docId = getDocIdForFile(file);
        } else {
            file = getFileForDocId(docId);
        }

        int flags = 0;
        if (file.isDirectory()) {
            if (file.canWrite()) {
                flags = flags | DocumentsContract.Document.FLAG_DIR_SUPPORTS_CREATE;
            }
        } else if (file.canWrite()) {
            flags = flags | DocumentsContract.Document.FLAG_SUPPORTS_WRITE;
        }
        File parentFile = file.getParentFile();
        if (parentFile != null && parentFile.canWrite()) {
            flags = flags | DocumentsContract.Document.FLAG_SUPPORTS_DELETE;
            flags = flags | DocumentsContract.Document.FLAG_SUPPORTS_RENAME;
        }

        String displayName = file.getName();
        String mimeType = getMimeType(file);
        if (mimeType.startsWith("image/")) {
            flags = flags | DocumentsContract.Document.FLAG_SUPPORTS_THUMBNAIL;
        }

        MatrixCursor.RowBuilder row = result.newRow();
        row.add(DocumentsContract.Document.COLUMN_DOCUMENT_ID, docId);
        row.add(DocumentsContract.Document.COLUMN_DISPLAY_NAME, displayName);
        row.add(DocumentsContract.Document.COLUMN_SIZE, file.length());
        row.add(DocumentsContract.Document.COLUMN_MIME_TYPE, mimeType);
        row.add(DocumentsContract.Document.COLUMN_LAST_MODIFIED, file.lastModified());
        row.add(DocumentsContract.Document.COLUMN_FLAGS, flags);
        row.add(DocumentsContract.Document.COLUMN_ICON, R.mipmap.ic_launcher);
    }

    public static boolean isDocumentProviderEnabled(Context context) {
        ComponentName componentName = new ComponentName(context, AlpineDocumentProvider.class);
        int state = context.getPackageManager().getComponentEnabledSetting(componentName);
        return state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED ||
               state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT;
    }

    public static void setDocumentProviderEnabled(Context context, boolean enabled) {
        if (isDocumentProviderEnabled(context) == enabled) {
            return;
        }
        ComponentName componentName = new ComponentName(context, AlpineDocumentProvider.class);
        int newState = enabled ? 
            PackageManager.COMPONENT_ENABLED_STATE_ENABLED : 
            PackageManager.COMPONENT_ENABLED_STATE_DISABLED;

        context.getPackageManager().setComponentEnabledSetting(
            componentName,
            newState,
            PackageManager.DONT_KILL_APP
        );
    }

    /**
     * Get the document id given a file. This document id must be consistent across time as other
     * applications may save the ID and use it to reference documents later.
     *
     * The reverse of {@link #getFileForDocId}.
     */
    private static String getDocIdForFile(File file) {
        return file.getAbsolutePath();
    }

    /** The user's files, the only ones other apps may reach. */
    private File getHome() {
        return new File(getContext().getFilesDir(), "public");
    }

    /**
     * Get the file given a document id (the reverse of {@link #getDocIdForFile}).
     * The app that asks chooses the id: it can name any file of Kite.
     */
    private File getFileForDocId(String docId) throws FileNotFoundException {
        File file = new File(docId);
        try {
            File target = file.getCanonicalFile();
            if (file.exists() && isInside(getHome(), target)) return file;
        } catch (IOException ignored) {
            // Not a file
        }
        throw new FileNotFoundException(docId + " not found");
    }

    /** Like getFileForDocId, but a link is the link itself, wherever it leads. */
    private File getEntryForDocId(String docId) throws FileNotFoundException {
        File file = new File(docId);
        boolean exists = file.exists() || isLink(file);
        boolean holdsHome = !isLink(file) && isInside(file, getHome());
        if (exists && !holdsHome && isInside(getHome(), file)) return file;
        throw new FileNotFoundException(docId + " not found");
    }

    /** Whether the entry is in the folder, or is the folder. */
    private static boolean isInside(File folder, File entry) {
        try {
            String top = folder.getCanonicalPath();
            File parent = entry.getCanonicalFile();
            // Where a link is counts, not where it leads.
            if (isLink(entry)) parent = new File(entry.getParentFile().getCanonicalFile(), entry.getName());
            return parent.getPath().equals(top) || parent.getPath().startsWith(top + File.separator);
        } catch (IOException error) {
            return false;
        }
    }

    private static boolean isLink(File file) {
        return Files.isSymbolicLink(file.toPath());
    }

    private static boolean deleteAll(File file) {
        File[] files = isLink(file) ? null : file.listFiles();
        if (files != null) {
            for (File child : files) deleteAll(child);
        }
        return file.delete();
    }

    private static void requireName(String name) throws FileNotFoundException {
        if (
            name == null || name.trim().isEmpty() || name.contains(File.separator) ||
            name.equals(".") || name.equals("..")
        ) {
            throw new FileNotFoundException("Invalid name: " + name);
        }
    }

    private static String getMimeType(File file) {
        if (file.isDirectory()) {
            return DocumentsContract.Document.MIME_TYPE_DIR;
        } else {
            String name = file.getName();
            int lastDot = name.lastIndexOf('.');
            if (lastDot >= 0) {
                String extension = name.substring(lastDot + 1).toLowerCase(Locale.getDefault());
                String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);
                if (mime != null) {
                    return mime;
                }
            }
            return "application/octet-stream";
        }
    }
    private int resolveLauncherIcon() {
        Context context = getContext();
        if (context == null) return android.R.mipmap.sym_def_app_icon;
        int icon = context.getResources().getIdentifier("ic_launcher", "mipmap", context.getPackageName());
        return icon != 0 ? icon : android.R.mipmap.sym_def_app_icon;
    }

    private String getApplicationLabel() {
        Context context = getContext();
        if (context == null) return "Kite";
        PackageManager pm = context.getPackageManager();
        try {
            CharSequence label = pm.getApplicationLabel(context.getApplicationInfo());
            return label != null ? label.toString() : "Kite";
        } catch (Exception ignored) {
            return "Kite";
        }
    }
}
