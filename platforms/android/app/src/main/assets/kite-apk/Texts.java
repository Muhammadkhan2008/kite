package kite.apk;

/** Text as it is written in Android's XML files. */
final class Texts {

  /** A text resource: spaces are joined, "quotes" keep them, \n and \' work. */
  static String read(String text) {
    StringBuilder result = new StringBuilder();
    boolean quoted = false;
    boolean space = false;
    String trimmed = text.strip();
    for (int index = 0; index < trimmed.length(); index++) {
      char letter = trimmed.charAt(index);
      if (letter == '"') {
        quoted = !quoted;
        continue;
      }
      if (!quoted && Character.isWhitespace(letter)) {
        space = true;
        continue;
      }
      if (space) result.append(' ');
      space = false;
      if (letter != '\\' || index + 1 == trimmed.length()) {
        result.append(letter);
        continue;
      }
      char next = trimmed.charAt(++index);
      if (next == 'u' && index + 4 < trimmed.length() + 0) {
        String code = trimmed.substring(index + 1, index + 5);
        if (code.matches("[0-9a-fA-F]{4}")) {
          result.append((char) Integer.parseInt(code, 16));
          index += 4;
          continue;
        }
      }
      result.append(next == 'n' ? '\n' : next == 't' ? '\t' : next);
    }
    return result.toString();
  }

  /** An attribute's text for the encoder, which reads a first @, ?, # or \ itself. */
  static String protect(String text) {
    if (text.indexOf('\\') < 0) return text.matches("[@?].*") && !text.matches("@(null|empty)") ? "\\" + text : text;
    StringBuilder result = new StringBuilder();
    for (int index = 0; index < text.length(); index++) {
      char letter = text.charAt(index);
      if (letter != '\\' || index + 1 == text.length()) {
        result.append(letter);
        continue;
      }
      char next = text.charAt(++index);
      if (next == 'u' && text.substring(index).matches("(?s)u[0-9a-fA-F]{4}.*")) {
        result.append((char) Integer.parseInt(text.substring(index + 1, index + 5), 16));
        index += 4;
      } else result.append(next == 'n' ? '\n' : next == 't' ? '\t' : next);
    }
    String plain = result.toString();
    return plain.matches("(?s)[@?#\\\\].*") ? "\\" + plain : plain;
  }
}
