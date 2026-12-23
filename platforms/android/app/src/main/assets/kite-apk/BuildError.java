package kite.apk;

/** A problem in the project, told to the user without a stack trace. */
final class BuildError extends RuntimeException {

  BuildError(String message) {
    super(message);
  }
}
