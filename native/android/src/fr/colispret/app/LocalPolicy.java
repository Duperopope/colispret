package fr.colispret.app;

import java.net.URI;

/** Pure Java rules used by the WebView boundary and executable JVM tests. */
public final class LocalPolicy {
    public static final String TEAM_API_HOST = "npduxphuhsalmkmlhebs.supabase.co";
    public static final String TEAM_API_ORIGIN = "https://" + TEAM_API_HOST;
    private static final String FACTOR_ID = "/auth/v1/factors/[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}";

    public static boolean connectedPackage(String name) {
        return "fr.colispret.app.team".equals(name) || "fr.colispret.app.team.debug".equals(name);
    }

    /** Browser's Fetch still enforces the CSP, CORS and application's redirect policy. */
    public static boolean apiRequest(String value, String method, boolean mainFrame) {
        if (mainFrame || method == null) return false;
        try {
            URI uri = URI.create(value);
            if (!"https".equals(uri.getScheme()) || !TEAM_API_HOST.equals(uri.getRawAuthority())
                || uri.getRawFragment() != null) return false;
            String path = uri.getRawPath();
            if (path == null) return false;
            if ("GET".equals(method)) return "/auth/v1/user".equals(path);
            if ("DELETE".equals(method)) return path.matches(FACTOR_ID);
            boolean post = path.matches("/rest/v1/rpc/cp_[a-z0-9_]{1,80}") ||
                path.matches("/auth/v1/(token|signup|logout|factors)") ||
                path.matches(FACTOR_ID + "/(challenge|verify)");
            if ("POST".equals(method)) return post;
            return "OPTIONS".equals(method) && (post || path.matches(FACTOR_ID) || "/auth/v1/user".equals(path));
        } catch (IllegalArgumentException | NullPointerException e) { return false; }
    }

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
