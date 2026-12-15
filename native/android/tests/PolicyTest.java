import fr.colispret.app.LocalPolicy;
public class PolicyTest {
    static void check(boolean value) { if (!value) throw new AssertionError(); }
    public static void main(String[] args) {
        check(LocalPolicy.localPage("https://appassets.androidplatform.net/colispret/#section"));
        check(LocalPolicy.localPage("https://appassets.androidplatform.net/colispret/index.html"));
        check("colispret/assets/main.js".equals(LocalPolicy.assetPath("https://appassets.androidplatform.net/colispret/assets/main.js")));
        for (String value : new String[]{null,"file:///colispret/index.html","content://provider/colispret/index.html","javascript:alert(1)","https://evil.example/colispret/index.html","https://appassets.androidplatform.net.evil.example/colispret/index.html","https://x@appassets.androidplatform.net/colispret/index.html","https://appassets.androidplatform.net:443/colispret/index.html","https://appassets.androidplatform.net/colispret/../private","https://appassets.androidplatform.net/colispret/%2e%2e/private","https://appassets.androidplatform.net/colispret/a%5cb","https://appassets.androidplatform.net/colispret/index.html?client=secret"}) {
            check(LocalPolicy.assetPath(value)==null);
            check(!LocalPolicy.localPage(value));
        }
        check(LocalPolicy.external("https://developer.android.com/"));
        for (String value : new String[]{"http://example.org","intent://x","javascript:alert(1)","https://user:password@example.org","https://example.org:8080","https://appassets.androidplatform.net/colispret/"}) check(!LocalPolicy.external(value));
        check(!LocalPolicy.filename("../a\\b\n.json").contains("/"));
        check(LocalPolicy.filename(" ").equals("colispret"));
        System.out.println("LocalPolicy: local assets, main frame, external schemes and filenames verified");
    }
}
