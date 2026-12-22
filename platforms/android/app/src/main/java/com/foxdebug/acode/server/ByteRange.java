package com.foxdebug.acode.server;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** The part of a file that a "Range" header asks for; both ends are included. */
final class ByteRange {

  private static final Pattern HEADER = Pattern.compile(
    "bytes=(\\d{0,18})-(\\d{0,18})"
  );

  final long start;
  final long end;

  private ByteRange(long start, long end) {
    this.start = start;
    this.end = end;
  }

  long length() {
    return end - start + 1;
  }

  /**
   * Null when there is no range or it makes no sense: the whole file is the
   * answer then. A start behind the end of the file cannot be satisfied.
   */
  static ByteRange parse(String header, long fileLength) {
    Matcher match = HEADER.matcher(header == null ? "" : header.trim());
    if (!match.matches()) return null;
    String first = match.group(1);
    String last = match.group(2);
    if (first.isEmpty() && last.isEmpty()) return null;
    if (first.isEmpty()) {
      // "-500" is the last 500 bytes.
      long count = Long.parseLong(last);
      long start = count == 0 ? fileLength : Math.max(0, fileLength - count);
      return new ByteRange(start, fileLength - 1);
    }
    long start = Long.parseLong(first);
    long end = last.isEmpty() ? Long.MAX_VALUE : Long.parseLong(last);
    if (end < start) return null;
    return new ByteRange(start, Math.min(end, fileLength - 1));
  }
}
