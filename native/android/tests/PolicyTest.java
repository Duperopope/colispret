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
        String host=LocalPolicy.TEAM_API_ORIGIN;
        check(LocalPolicy.connectedPackage("fr.colispret.app.team"));
        check(LocalPolicy.connectedPackage("fr.colispret.app.team.debug"));
        check(!LocalPolicy.connectedPackage("fr.colispret.app"));
        check(!LocalPolicy.connectedPackage("fr.colispret.app.debug"));
        check(LocalPolicy.apiRequest(host+"/auth/v1/token?grant_type=password","POST",false));
        check(LocalPolicy.apiRequest(host+"/auth/v1/user","GET",false));
        check(LocalPolicy.apiRequest(host+"/rest/v1/rpc/cp_my_actor","POST",false));
        check(LocalPolicy.apiRequest(host+"/rest/v1/rpc/cp_my_actor","OPTIONS",false));
        check(LocalPolicy.apiRequest(host+"/auth/v1/factors/00000000-0000-4000-8000-000000000001/verify","POST",false));
        check(!LocalPolicy.apiRequest(host+"/auth/v1/token","POST",true));
        check(!LocalPolicy.apiRequest(host+"/auth/v1/token","GET",false));
        for (String value : new String[]{host+".evil.invalid/rest/v1/rpc/cp_my_actor",host+":443/auth/v1/token",
                host+"/rest/v1/actors",host+"/auth/v1/admin/users",host+"/storage/v1/object/secret",
                host+"/auth/v1/%74oken",host+"/rest/v1/rpc/../actors",host+"/auth/v1/user#x",
                "https://foo@npduxphuhsalmkmlhebs.supabase.co/auth/v1/token",
                "http://npduxphuhsalmkmlhebs.supabase.co/auth/v1/token"}) {
            check(!LocalPolicy.apiRequest(value,"POST",false));
        }
        System.out.println("LocalPolicy: local assets, main frame, external schemes and filenames verified");
    }
}
