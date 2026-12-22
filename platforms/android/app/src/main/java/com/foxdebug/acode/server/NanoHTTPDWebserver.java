package com.foxdebug.acode.server;

import android.content.ContentResolver;
import android.content.Context;
import android.net.Uri;
import android.util.Log;
import androidx.documentfile.provider.DocumentFile;
import fi.iki.elonen.NanoHTTPD;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.lang.reflect.Method;
import java.net.URLConnection;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import com.foxdebug.acode.file.ModifiedTime;
import com.foxdebug.acode.runtime.Callback;
import com.foxdebug.acode.runtime.Payload;
import org.json.JSONException;
import org.json.JSONObject;

public class NanoHTTPDWebserver extends NanoHTTPD {

  /** Long enough for a tool that waits for a server to start. */
  private static final long ANSWER_MS = 5 * 60 * 1000;
  private static final long MAX_BODY = 8 * 1024 * 1024;

  private final Map<String, CompletableFuture<JSONObject>> waiting = new ConcurrentHashMap<>();
  private volatile boolean stopped;
  public volatile Callback onRequestCallbackContext;
  Context context;

  public NanoHTTPDWebserver(int port, Context context) {
    super("127.0.0.1", port);
    this.context = context;
  }

  private String getBodyText(IHTTPSession session) {
    Map<String, String> files = new HashMap<String, String>();
    Method method = session.getMethod();
    if (Method.PUT.equals(method) || Method.POST.equals(method)) {
      // Without a charset NanoHTTPD reads the text as ASCII.
      String type = session.getHeaders().get("content-type");
      if (type != null && !type.contains("charset") && !type.startsWith("multipart/")) {
        session.getHeaders().put("content-type", type + "; charset=UTF-8");
      }
      try {
        session.parseBody(files);
      } catch (IOException ioe) {
        return "{}";
      } catch (ResponseException re) {
        return "{}";
      }
    }
    // get the POST body
    return files.get("postData");
  }

  /**
   * Create a request object
   * <p>
   * [ "requestId": requestUUID, " body": request.jsonObject ?? "", " headers":
   * request.headers, " method": request.method, " path": request.url.path, "
   * query": request.url.query ?? "" ]
   *
   * @param session
   * @return
   */
  private JSONObject createJSONRequest(String requestId, IHTTPSession session)
    throws JSONException {
    JSONObject jsonRequest = new JSONObject();
    jsonRequest.put("requestId", requestId);
    jsonRequest.put("body", this.getBodyText(session));
    // A bare Map would reach JavaScript as one string.
    jsonRequest.put("headers", new JSONObject(session.getHeaders()));
    jsonRequest.put("method", session.getMethod());
    jsonRequest.put("path", session.getUri());
    jsonRequest.put("query", session.getQueryParameterString());
    return jsonRequest;
  }

  private String getContentType(JSONObject responseObject)
    throws JSONException {
    if (
      responseObject.has("headers") &&
      responseObject.getJSONObject("headers").has("Content-Type")
    ) {
      return responseObject.getJSONObject("headers").getString("Content-Type");
    } else {
      return "text/plain";
    }
  }

  private Response newFixedFileResponse(DocumentFile file, String mime)
    throws FileNotFoundException, IOException {
    Response res;
    res =
      newFixedLengthResponse(
        Response.Status.OK,
        mime,
        getInputStream(file),
        file.length()
      );
    res.addHeader("Accept-Ranges", "bytes");
    return res;
  }

  Response serveFile(
    Map<String, String> header,
    DocumentFile file,
    String mime
  ) {
    Response res;
    try {
      // Calculate etag
      long fileLen = file.length();
      String path = file.getUri().toString();
      String etag = Integer.toHexString(
        (path + ModifiedTime.of(file) + "" + fileLen).hashCode()
      );

      ByteRange range = ByteRange.parse(header.get("range"), fileLen);

      // get if-range header. If present, it must match etag or else we
      // should ignore the range request
      String ifRange = header.get("if-range");
      boolean headerIfRangeMissingOrMatching =
        (ifRange == null || etag.equals(ifRange));

      String ifNoneMatch = header.get("if-none-match");
      boolean headerIfNoneMatchPresentAndMatching =
        ifNoneMatch != null &&
        ("*".equals(ifNoneMatch) || ifNoneMatch.equals(etag));

      if (
        headerIfRangeMissingOrMatching &&
        range != null &&
        range.start < fileLen
      ) {
        // range request that matches current etag
        // and the start of the range is satisfiable
        if (headerIfNoneMatchPresentAndMatching) {
          // range request that matches current etag
          // and the start of the range is satisfiable
          // would return range from file
          // respond with not-modified
          res = newFixedLengthResponse(Response.Status.NOT_MODIFIED, mime, "");
          res.addHeader("ETag", etag);
        } else {
          InputStream is = getInputStream(file);
          is.skip(range.start);

          res =
            newFixedLengthResponse(
              Response.Status.PARTIAL_CONTENT,
              mime,
              is,
              range.length()
            );
          res.addHeader("Accept-Ranges", "bytes");
          res.addHeader("Content-Length", "" + range.length());

          String contentRange =
            "bytes " + range.start + "-" + range.end + "/" + fileLen;
          res.addHeader("Content-Range", contentRange);
          res.addHeader("ETag", etag);
        }
      } else {
        if (
          headerIfRangeMissingOrMatching &&
          range != null
        ) {
          // return the size of the file
          // 4xx responses are not trumped by if-none-match
          res =
            newFixedLengthResponse(
              Response.Status.RANGE_NOT_SATISFIABLE,
              NanoHTTPD.MIME_PLAINTEXT,
              ""
            );
          res.addHeader("Content-Range", "bytes */" + fileLen);
          res.addHeader("ETag", etag);
        } else if (range == null && headerIfNoneMatchPresentAndMatching) {
          // full-file-fetch request
          // would return entire file
          // respond with not-modified
          res = newFixedLengthResponse(Response.Status.NOT_MODIFIED, mime, "");
          res.addHeader("ETag", etag);
        } else if (
          !headerIfRangeMissingOrMatching && headerIfNoneMatchPresentAndMatching
        ) {
          // range request that doesn't match current etag
          // would return entire (different) file
          // respond with not-modified

          res = newFixedLengthResponse(Response.Status.NOT_MODIFIED, mime, "");
          res.addHeader("ETag", etag);
        } else {
          // supply the file
          res = newFixedFileResponse(file, mime);
          res.addHeader("Content-Length", "" + fileLen);
          res.addHeader("ETag", etag);
        }
      }
    } catch (Exception e) {
      Log.d("ServeFileError", e.getMessage());
      String type = e.getClass().getName();
      if (type.equals("FileNotFoundException")) res =
        newFixedLengthResponse(
          Response.Status.NOT_FOUND,
          NanoHTTPD.MIME_PLAINTEXT,
          e.getMessage()
        ); else res =
        newFixedLengthResponse(
          Response.Status.FORBIDDEN,
          NanoHTTPD.MIME_PLAINTEXT,
          e.getMessage()
        );
    }

    return res;
  }

  /** The app's answer to a request it got through onRequestCallbackContext. */
  public void answer(String requestId, JSONObject data) {
    CompletableFuture<JSONObject> request = waiting.get(requestId);
    if (request != null) request.complete(data);
  }

  @Override
  public void stop() {
    stopped = true;
    super.stop();
    for (CompletableFuture<JSONObject> request : waiting.values()) {
      request.cancel(true);
    }
  }

  @Override
  public Response serve(IHTTPSession session) {
    Callback listener = this.onRequestCallbackContext;
    if (listener == null) return plain(Response.Status.SERVICE_UNAVAILABLE, "Starting");
    if (bodySize(session) > MAX_BODY) {
      return plain(Response.Status.PAYLOAD_TOO_LARGE, "Too large");
    }

    String requestId = UUID.randomUUID().toString();
    CompletableFuture<JSONObject> answer = new CompletableFuture<>();
    waiting.put(requestId, answer);
    try {
      // Clients ask again when their connection ends: that request came after stop() looked.
      if (stopped) return plain(Response.Status.SERVICE_UNAVAILABLE, "Stopped");
      Payload request = new Payload(
        Payload.Status.OK,
        this.createJSONRequest(requestId, session)
      );
      request.setKeepCallback(true);
      listener.sendPayload(request);
      return respond(session, answer.get(ANSWER_MS, TimeUnit.MILLISECONDS));
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return plain(Response.Status.SERVICE_UNAVAILABLE, "Stopped");
    } catch (Exception e) {
      Log.w("NanoHTTPDWebserver", "No answer for " + session.getUri(), e);
      return plain(Response.Status.SERVICE_UNAVAILABLE, "Kite did not answer");
    } finally {
      waiting.remove(requestId);
    }
  }

  private Response respond(IHTTPSession session, JSONObject data)
    throws JSONException {
    Response response;
    if (data.has("path")) {
      String path = data.getString("path");
      response = serveFile(
        session.getHeaders(),
        getFile(path),
        URLConnection.guessContentTypeFromName(path)
      );
    } else {
      Response.Status status = Response.Status.lookup(data.optInt("status", 200));
      response = newFixedLengthResponse(
        status == null ? Response.Status.INTERNAL_ERROR : status,
        getContentType(data),
        data.optString("body")
      );
    }
    JSONObject headers = data.optJSONObject("headers");
    if (headers != null) {
      Iterator<String> keys = headers.keys();
      while (keys.hasNext()) {
        String key = keys.next();
        response.addHeader(key, headers.getString(key));
      }
    }
    return response;
  }

  private static Response plain(Response.Status status, String text) {
    return newFixedLengthResponse(status, NanoHTTPD.MIME_PLAINTEXT, text);
  }

  private static long bodySize(IHTTPSession session) {
    try {
      return Long.parseLong(session.getHeaders().getOrDefault("content-length", "0"));
    } catch (NumberFormatException e) {
      return Long.MAX_VALUE;
    }
  }

  private DocumentFile getFile(String filePath) {
    Uri fileUri = Uri.parse(filePath);
    DocumentFile documentFile = null;
    if (filePath.matches("file:///(.*)")) {
      File file = new File(fileUri.getPath());
      documentFile = DocumentFile.fromFile(file);
    } else {
      documentFile =
        DocumentFile.fromSingleUri(this.context, Uri.parse(filePath));
    }

    return documentFile;
  }

  private InputStream getInputStream(DocumentFile file)
    throws FileNotFoundException, IOException {
    Uri uri = file.getUri();
    ContentResolver contentResolver = context.getContentResolver();
    return contentResolver.openInputStream(uri);
  }
}
