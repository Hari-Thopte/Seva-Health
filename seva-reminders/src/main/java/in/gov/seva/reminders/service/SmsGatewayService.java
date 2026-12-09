package in.gov.seva.reminders.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class SmsGatewayService {

    private static final Logger log = LoggerFactory.getLogger(SmsGatewayService.class);

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();
    private final ObjectMapper objectMapper;

    @Value("${seva.sms.textbee.api-key:}")
    private String textbeeApiKey;

    @Value("${seva.sms.textbee.device-id:}")
    private String textbeeDeviceId;

    @Value("${seva.sms.sender-name:ASHA}")
    private String senderName;

    public SmsGatewayService(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public record SmsResult(boolean sent, String gateway, int statusCode, String detail) {
    }

    public SmsResult sendSms(String rawPhone, String message) {
        String digits = rawPhone == null ? "" : rawPhone.replaceAll("\\D", "");
        if (digits.length() < 10) {
            return new SmsResult(false, "TextBee", 400, "Invalid 10-digit phone number");
        }
        String cleanPhone = digits.substring(digits.length() - 10);

        if (textbeeApiKey == null || textbeeApiKey.isBlank()) {
            log.warn("[TEXTBEE] TEXTBEE_API_KEY is not set; skipping real SMS to +91{}", cleanPhone);
            return new SmsResult(false, "TextBee (unconfigured)", 0, "TEXTBEE_API_KEY not configured");
        }

        String formattedMessage = "[" + senderName + "]: " + message;
        String deviceId = textbeeDeviceId == null ? "" : textbeeDeviceId.trim();
        String url = deviceId.isBlank()
                ? "https://api.textbee.dev/api/v1/gateway/send-sms"
                : "https://api.textbee.dev/api/v1/gateway/devices/" + deviceId + "/send-sms";

        try {
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("recipients", List.of("+91" + cleanPhone));
            payload.put("message", formattedMessage);
            if (!deviceId.isBlank()) {
                payload.put("deviceId", deviceId);
            }

            String jsonBody = objectMapper.writeValueAsString(payload);
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(Duration.ofSeconds(15))
                    .header("x-api-key", textbeeApiKey.trim())
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(jsonBody))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            int status = response.statusCode();
            String body = response.body() == null ? "" : response.body();

            boolean apiOk = false;
            String detail = body;
            if (!body.isBlank()) {
                try {
                    JsonNode node = objectMapper.readTree(body);
                    apiOk = (status >= 200 && status < 300) && (
                            node.path("success").asBoolean(false)
                                    || node.hasNonNull("smsBatchId")
                                    || node.hasNonNull("data")
                                    || "success".equalsIgnoreCase(node.path("status").asText())
                    );
                    if (node.hasNonNull("message")) {
                        detail = node.get("message").asText();
                    }
                } catch (Exception ignored) {
                    apiOk = status >= 200 && status < 300;
                }
            }

            if (apiOk) {
                log.info("[TEXTBEE] Sent SMS to +91{} (status={})", cleanPhone, status);
                return new SmsResult(true, "TextBee", status, "SMS dispatched to +91" + cleanPhone);
            } else {
                log.warn("[TEXTBEE] Failed SMS to +91{} (status={}): {}", cleanPhone, status, detail);
                return new SmsResult(false, "TextBee", status, detail);
            }
        } catch (Exception ex) {
            log.error("[TEXTBEE] Exception sending SMS to +91{}: {}", cleanPhone, ex.getMessage());
            return new SmsResult(false, "TextBee", 500, ex.getMessage());
        }
    }
}
