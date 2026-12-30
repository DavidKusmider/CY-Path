package server;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Arrays;
import java.util.HexFormat;

import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Recognizes a browser with a random id kept in a cookie, and sends the security headers.
 * The id is the only proof that a browser may play a pawn, so the page can't read it.
 * The rest of the server and the database only know its hash: a stolen database doesn't let anybody play
 */
@Component
class PlayerFilter extends OncePerRequestFilter {
    private static final String COOKIE = "cypath_player";
    private static final int MAX_BODY = 2 * Position.MAX_SAVE_LENGTH;

    private final SecureRandom random = new SecureRandom();
    private final GameSettings settings;
    private final SiteVersion version;

    PlayerFilter(GameSettings settings, SiteVersion version) {
        this.settings = settings;
        this.version = version;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain) throws ServletException, IOException {
        response.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; "
                + "connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader("Referrer-Policy", "no-referrer");
        response.setHeader("Cross-Origin-Opener-Policy", "same-origin");
        response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");

        if (request.getRequestURI().startsWith("/api/")) {
            response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
            response.setHeader(SiteVersion.HEADER, version.value());
            String site = request.getHeader("Sec-Fetch-Site");
            boolean changes = !request.getMethod().equals("GET") && !request.getMethod().equals("HEAD");
            // Another site can't make a browser play. The cookie is also SameSite=Strict
            if (changes && site != null && !site.equals("same-origin")) {
                response.setStatus(403);
                return;
            }
            if (request.getContentLengthLong() > MAX_BODY || (changes && request.getContentLengthLong() < 0)) {
                response.setStatus(413);
                return;
            }
            request.setAttribute("player", hash(player(request, response)));
        }
        chain.doFilter(request, response);
    }

    /** The answer of an event stream is written by another thread, which doesn't need the filter */
    @Override
    protected boolean shouldNotFilterAsyncDispatch() {
        return true;
    }

    private static String hash(String id) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(id.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private String player(HttpServletRequest request, HttpServletResponse response) {
        Cookie[] cookies = request.getCookies();
        if (cookies != null) {
            String id = Arrays.stream(cookies).filter(c -> c.getName().equals(COOKIE)).map(Cookie::getValue)
                    .filter(value -> value.matches("[0-9a-f]{32}")).findFirst().orElse(null);
            if (id != null) {
                return id;
            }
        }
        byte[] bytes = new byte[16];
        random.nextBytes(bytes);
        String id = HexFormat.of().formatHex(bytes);
        response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from(COOKIE, id).httpOnly(true).secure(settings.secureCookies())
                .sameSite("Strict").path("/").maxAge(Duration.ofDays(30)).build().toString());
        return id;
    }
}
