package com.foxdebug.acode.sftp;

import com.sshtools.client.sftp.SftpChannel;
import com.sshtools.client.sftp.SftpClient;
import com.sshtools.client.sftp.SftpFile;
import com.sshtools.client.sftp.TransferCancelledException;
import com.sshtools.common.sftp.SftpFileAttributes;
import com.sshtools.common.sftp.SftpStatusException;
import com.sshtools.common.ssh.SshException;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Paths;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** What Kite does with the files of a server. Every path is absolute. */
final class SftpFiles {

    private SftpFiles() {}

    static JSONArray list(SftpClient client, String folder)
        throws SftpStatusException, SshException, JSONException {
        JSONArray list = new JSONArray();
        for (SftpFile file : client.ls(folder)) {
            String name = file.getFilename();
            if (name.equals(".") || name.equals("..")) continue;
            list.put(describe(client, join(folder, name), file.attributes()));
        }
        return list;
    }

    static JSONObject stat(SftpClient client, String path)
        throws SftpStatusException, SshException, JSONException {
        SftpFileAttributes entry = find(client, path);
        if (entry != null) return describe(client, path, entry);
        return new JSONObject().put("exists", false).put("name", name(path)).put("url", path);
    }

    static void create(SftpClient client, String path, String text)
        throws SftpStatusException, SshException, TransferCancelledException {
        checkFree(client, path);
        client.put(new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8)), path);
    }

    /** The library would move it into a folder that has the new name. */
    static void rename(SftpClient client, String from, String to)
        throws SftpStatusException, SshException {
        checkFree(client, to);
        client.getSubsystemChannel().renameFile(from, to);
    }

    /** Of a link only the link goes; the library empties the folder it leads to. */
    static void delete(SftpClient client, String path, boolean withContents)
        throws SftpStatusException, SshException {
        SftpChannel channel = client.getSubsystemChannel();
        if (!channel.getLinkAttributes(path).isDirectory()) {
            channel.removeFile(path);
            return;
        }
        if (withContents) {
            for (SftpFile file : client.ls(path)) {
                String name = file.getFilename();
                if (!name.equals(".") && !name.equals("..")) delete(client, join(path, name), true);
            }
        }
        channel.removeDirectory(path);
    }

    private static void checkFree(SftpClient client, String path)
        throws SftpStatusException, SshException {
        if (find(client, path) == null) return;
        throw new SftpStatusException(
            SftpStatusException.SSH_FX_FILE_ALREADY_EXISTS,
            "\"" + name(path) + "\" already exists."
        );
    }

    /** The entry itself, also for a link; null when there is none. */
    private static SftpFileAttributes find(SftpClient client, String path)
        throws SftpStatusException, SshException {
        try {
            return client.getSubsystemChannel().getLinkAttributes(path);
        } catch (SftpStatusException e) {
            boolean isMissing =
                e.getStatus() == SftpStatusException.SSH_FX_NO_SUCH_FILE ||
                e.getStatus() == SftpStatusException.SSH_FX_NO_SUCH_PATH;
            if (isMissing) return null;
            throw e;
        }
    }

    private static JSONObject describe(SftpClient client, String path, SftpFileAttributes entry)
        throws SshException, JSONException {
        JSONObject about = new JSONObject();
        SftpFileAttributes file = entry;
        if (entry.isLink()) {
            try {
                String target = client.getSymbolicLinkTarget(path);
                about.put("linkTarget", Paths.get(parent(path)).resolve(target).normalize().toString());
                file = client.getSubsystemChannel().getAttributes(path);
            } catch (SftpStatusException e) {
                // It leads to nothing, or to something this user may not see.
            }
        }
        String permissions = file.toPermissionsString();
        return about
            .put("name", name(path))
            .put("url", path)
            .put("exists", true)
            .put("isLink", entry.isLink())
            .put("isFile", file.isFile())
            .put("isDirectory", file.isDirectory())
            .put("canRead", permissions.charAt(1) == 'r')
            .put("canWrite", permissions.charAt(2) == 'w')
            .put("permissions", permissions)
            .put("length", file.sizeOr().map(size -> size.longValue()).orElse(0L))
            .put("lastModified", file.lastModifiedTimeOr().map(time -> time.toMillis()).orElse(0L));
    }

    private static String join(String folder, String name) {
        return folder.endsWith("/") ? folder + name : folder + "/" + name;
    }

    private static String parent(String path) {
        return path.substring(0, path.lastIndexOf('/') + 1);
    }

    private static String name(String path) {
        String name = path.substring(path.lastIndexOf('/') + 1);
        return name.isEmpty() ? "/" : name;
    }
}
