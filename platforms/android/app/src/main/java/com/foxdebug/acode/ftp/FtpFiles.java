package com.foxdebug.acode.ftp;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import org.apache.commons.net.ftp.FTPClient;
import org.apache.commons.net.ftp.FTPFile;
import org.apache.commons.net.ftp.FTPReply;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** What Kite does with the files of a server. Every path is absolute. */
final class FtpFiles {

    private FtpFiles() {}

    static JSONArray list(FTPClient client, String folder) throws IOException, JSONException {
        JSONArray list = new JSONArray();
        for (FTPFile file : read(client, folder)) {
            String path = join(folder, file.getName());
            list.put(describe(client, path, file).put("url", path));
        }
        return list;
    }

    static JSONObject stat(FTPClient client, String path) throws IOException, JSONException {
        FTPFile file = find(client, path);
        if (file == null) throw new FtpRefusal("File not found.");
        return describe(client, path, file);
    }

    static boolean exists(FTPClient client, String path) throws IOException {
        return find(client, path) != null;
    }

    /** Whoever still reads the old copy keeps it: the new one takes its place at once. */
    static void download(FTPClient client, String path, File copy) throws IOException {
        File part = File.createTempFile("ftp", null, copy.getParentFile());
        try {
            try (OutputStream out = new FileOutputStream(part)) {
                check(client, client.retrieveFile(path, out));
            }
            if (!part.renameTo(copy)) throw new IOException("Cannot write " + copy.getName());
        } finally {
            part.delete();
        }
    }

    static void upload(FTPClient client, File copy, String path) throws IOException {
        try (InputStream in = new FileInputStream(copy)) {
            check(client, client.storeFile(path, in));
        }
    }

    static void createFolder(FTPClient client, String path) throws IOException {
        check(client, client.makeDirectory(path));
    }

    static void rename(FTPClient client, String from, String to) throws IOException {
        check(client, client.rename(from, to));
    }

    static void deleteFile(FTPClient client, String path) throws IOException {
        check(client, client.deleteFile(path));
    }

    /** Of a link to a folder only the link goes. */
    static void deleteFolder(FTPClient client, String path) throws IOException {
        FTPFile entry = entry(client, path);
        if (entry != null && entry.isSymbolicLink()) deleteFile(client, path);
        else deleteAll(client, path);
    }

    static void check(FTPClient client, boolean done) throws FtpRefusal {
        if (!done) throw new FtpRefusal("The server refused: " + client.getReplyString());
    }

    private static void deleteAll(FTPClient client, String folder) throws IOException {
        for (FTPFile file : read(client, folder)) {
            String path = join(folder, file.getName());
            if (file.isDirectory()) deleteAll(client, path);
            else deleteFile(client, path);
        }
        check(client, client.removeDirectory(folder));
    }

    /**
     * The folder is entered first: servers take a name such as "[id]" after
     * LIST for a pattern, and answer with an empty list for a missing folder.
     */
    private static List<FTPFile> read(FTPClient client, String folder) throws IOException {
        check(client, client.changeWorkingDirectory(folder));
        FTPFile[] files = client.listFiles();
        int reply = client.getReplyCode();
        // Some servers have this answer for an empty folder.
        boolean isEmpty = reply == FTPReply.FILE_ACTION_NOT_TAKEN;
        check(client, isEmpty || FTPReply.isPositiveCompletion(reply));
        List<FTPFile> inside = new ArrayList<>();
        for (FTPFile file : files) {
            if (file != null && !file.getName().equals(".") && !file.getName().equals("..")) inside.add(file);
        }
        return inside;
    }

    /** Null when there is nothing at this path. */
    private static FTPFile find(FTPClient client, String path) throws IOException {
        if (client.hasFeature("MLST")) {
            FTPFile file = client.mlistFile(path);
            if (file != null && (file.isFile() || file.isDirectory())) return file;
        }
        FTPFile entry = client.changeWorkingDirectory(parent(path)) ? entry(client, path) : null;
        if (entry != null || !client.changeWorkingDirectory(path)) return entry;
        FTPFile folder = new FTPFile();
        folder.setType(FTPFile.DIRECTORY_TYPE);
        return folder;
    }

    /** The line about this path in the list of its folder, also for a link. */
    private static FTPFile entry(FTPClient client, String path) throws IOException {
        for (FTPFile file : read(client, parent(path))) {
            if (file.getName().equals(name(path))) return file;
        }
        return null;
    }

    private static JSONObject describe(FTPClient client, String path, FTPFile file)
        throws IOException, JSONException {
        boolean isLink = file.isSymbolicLink();
        boolean isFolder = isLink ? client.changeWorkingDirectory(path) : file.isDirectory();
        return new JSONObject()
            .put("name", name(path))
            .put("length", file.getSize())
            .put("isLink", isLink)
            .put("link", file.getLink())
            .put("isDirectory", isFolder)
            .put("isFile", !isFolder)
            .put("lastModified", file.getTimestamp() == null ? 0 : file.getTimestamp().getTimeInMillis())
            .put("group", file.getGroup())
            .put("user", file.getUser())
            .put("canRead", mayUser(file, FTPFile.READ_PERMISSION))
            .put("canWrite", mayUser(file, FTPFile.WRITE_PERMISSION));
    }

    /** Servers on Windows do not tell permissions: then the server decides later. */
    private static boolean mayUser(FTPFile file, int permission) {
        boolean isTold = false;
        for (int who = FTPFile.USER_ACCESS; who <= FTPFile.WORLD_ACCESS; who++) {
            for (int what = FTPFile.READ_PERMISSION; what <= FTPFile.EXECUTE_PERMISSION; what++) {
                isTold |= file.hasPermission(who, what);
            }
        }
        return !isTold || file.hasPermission(FTPFile.USER_ACCESS, permission);
    }

    private static String join(String folder, String name) {
        return folder.endsWith("/") ? folder + name : folder + "/" + name;
    }

    private static String parent(String path) {
        return path.substring(0, path.lastIndexOf('/') + 1);
    }

    private static String name(String path) {
        return path.substring(path.lastIndexOf('/') + 1);
    }
}
