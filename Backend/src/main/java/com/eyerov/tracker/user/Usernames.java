package com.eyerov.tracker.user;

import java.util.Locale;
import java.util.regex.Pattern;

public final class Usernames {

    private static final Pattern VALID = Pattern.compile("^[a-z0-9._-]{3,50}$");

    private Usernames() {
    }

    public static String normalize(String rawUsername) {
        return rawUsername == null ? "" : rawUsername.trim().toLowerCase(Locale.ROOT);
    }

    public static boolean isValid(String normalizedUsername) {
        return normalizedUsername != null && VALID.matcher(normalizedUsername).matches();
    }
}
