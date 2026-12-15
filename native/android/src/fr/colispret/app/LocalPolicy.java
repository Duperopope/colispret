package fr.colispret.app;

import java.net.URI;

/** Pure Java rules used by the WebView boundary and executable JVM tests. */
public final class LocalPolicy {
    private LocalPolicy() { }
    public static String assetPath(String value) {
        try {
            URI uri = URI.create(value);
            if (!"https".equals(uri.getScheme()) || !"appassets.androidplatform.net".equals(uri.getRawAuthority()) || uri.getRawQuery() != null) return null;
            String path = uri.getPath();
            if (path == null || !path.startsWith("/colispret/") || path.contains("..") || path.contains("\\") || path.indexOf('\0') >= 0) return null;
            if (path.equals("/colispret/")) path += "index.html";
            return path.substring(1);
        } catch (IllegalArgumentException | NullPointerException e) { return null; }
    }
    public static boolean localPage(String value) {
        return "colispret/index.html".equals(assetPath(value));
    }
    public static boolean external(String value) {
        try {
            URI uri = URI.create(value);
            return "https".equals(uri.getScheme()) && uri.getHost() != null && uri.getRawUserInfo() == null
                && (uri.getPort() == -1 || uri.getPort() == 443) && !"appassets.androidplatform.net".equals(uri.getHost());
        } catch (IllegalArgumentException | NullPointerException e) { return false; }
    }
    public static String filename(String name) {
        String clean = name.replaceAll("[\\\\/\\p{Cntrl}]", "_").trim();
        if (clean.isEmpty() || clean.equals(".") || clean.equals("..")) return "colispret";
        return clean.substring(0, Math.min(clean.length(), 120));
    }
}
