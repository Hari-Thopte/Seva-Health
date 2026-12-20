package in.gov.seva.reminders.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.lang.NonNull;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * Fail-closed Admin API Key filter for /api/reminders/** endpoints.
 * Returns 401 Unauthorized if SEVA_ADMIN_KEY is unset/blank or does not match X-Admin-Key.
 */
@Component
public class AdminKeyFilter extends OncePerRequestFilter {

    private static final String ADMIN_KEY_HEADER = "X-Admin-Key";

    @Value("${seva.admin.key:}")
    private String configuredAdminKey;

    @Override
    protected boolean shouldNotFilter(@NonNull HttpServletRequest request) {
        String path = request.getRequestURI();
        return path == null || !path.startsWith("/api/reminders");
    }

    @Override
    protected void doFilterInternal(
            @NonNull HttpServletRequest request,
            @NonNull HttpServletResponse response,
            @NonNull FilterChain filterChain
    ) throws ServletException, IOException {
        if (configuredAdminKey == null || configuredAdminKey.isBlank()) {
            reject(response, "Admin API key is not configured (fail-closed)");
            return;
        }

        String providedKey = request.getHeader(ADMIN_KEY_HEADER);
        if (providedKey == null || !constantTimeEquals(configuredAdminKey, providedKey)) {
            reject(response, "Unauthorized: invalid or missing X-Admin-Key");
            return;
        }

        filterChain.doFilter(request, response);
    }

    private boolean constantTimeEquals(String expected, String actual) {
        return MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.UTF_8),
                actual.getBytes(StandardCharsets.UTF_8)
        );
    }

    private void reject(HttpServletResponse response, String message) throws IOException {
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"error\":\"" + message + "\"}");
    }
}
