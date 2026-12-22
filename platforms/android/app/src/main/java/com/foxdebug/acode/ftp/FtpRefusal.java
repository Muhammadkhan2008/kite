package com.foxdebug.acode.ftp;

import java.io.IOException;

/** The server, or the user, said no. Trying again gives the same answer. */
final class FtpRefusal extends IOException {

    FtpRefusal(String message) {
        super(message.trim());
    }
}
