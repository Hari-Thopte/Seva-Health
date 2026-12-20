package in.gov.seva.reminders.service;

import in.gov.seva.reminders.model.FollowupReminder;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;

@Service
public class ReminderService {

    private static final String BASE_SELECT = """
            SELECT
                f.id AS followup_id,
                f.patient_id,
                p.name AS patient_name,
                COALESCE(p.village, '') AS patient_village,
                f.due_date,
                COALESCE(f.type, 'antenatal') AS type,
                COALESCE(f.notes, '') AS notes,
                w.id AS worker_id,
                w.name AS worker_name,
                COALESCE(w.phone, '') AS worker_phone
            FROM followups f
            JOIN patients p ON p.id = f.patient_id
            JOIN workers w ON w.id = f.worker_id
            WHERE f.status = 'pending'
            """;

    private static FollowupReminder mapRow(ResultSet rs, int rowNum) throws SQLException {
        return new FollowupReminder(
                rs.getLong("followup_id"),
                rs.getLong("patient_id"),
                rs.getString("patient_name"),
                rs.getString("patient_village"),
                rs.getString("due_date"),
                rs.getString("type"),
                rs.getString("notes"),
                rs.getLong("worker_id"),
                rs.getString("worker_name"),
                rs.getString("worker_phone")
        );
    }

    private final JdbcTemplate jdbcTemplate;
    private final SmsGatewayService smsGatewayService;

    public ReminderService(JdbcTemplate jdbcTemplate, SmsGatewayService smsGatewayService) {
        this.jdbcTemplate = jdbcTemplate;
        this.smsGatewayService = smsGatewayService;
    }

    public List<FollowupReminder> getDueFollowups() {
        String sql = BASE_SELECT + """
                AND date(f.due_date) <= date('now', '+5 hours', '+30 minutes')
                ORDER BY f.due_date ASC
                """;
        return jdbcTemplate.query(sql, ReminderService::mapRow);
    }

    public List<FollowupReminder> getTomorrowFollowups() {
        String sql = BASE_SELECT + """
                AND date(f.due_date) = date('now', '+5 hours', '+30 minutes', '+1 day')
                ORDER BY f.due_date ASC
                """;
        return jdbcTemplate.query(sql, ReminderService::mapRow);
    }

    public Map<String, Object> triggerDueReminders() {
        List<FollowupReminder> items = getDueFollowups();
        List<Map<String, Object>> dispatched = items.stream()
                .map(r -> dispatchSms(r, formatDueMarathiSms(r)))
                .toList();
        long sentCount = dispatched.stream().filter(d -> Boolean.TRUE.equals(d.get("sent"))).count();
        return Map.of(
                "type", "due",
                "count", dispatched.size(),
                "sentCount", sentCount,
                "failedCount", dispatched.size() - sentCount,
                "dispatched", dispatched
        );
    }

    public Map<String, Object> triggerTomorrowReminders() {
        List<FollowupReminder> items = getTomorrowFollowups();
        List<Map<String, Object>> dispatched = items.stream()
                .map(r -> dispatchSms(r, formatTomorrowMarathiSms(r)))
                .toList();
        long sentCount = dispatched.stream().filter(d -> Boolean.TRUE.equals(d.get("sent"))).count();
        return Map.of(
                "type", "tomorrow",
                "count", dispatched.size(),
                "sentCount", sentCount,
                "failedCount", dispatched.size() - sentCount,
                "dispatched", dispatched
        );
    }

    private Map<String, Object> dispatchSms(FollowupReminder r, String message) {
        SmsGatewayService.SmsResult result = smsGatewayService.sendSms(r.workerPhone(), message);
        return Map.of(
                "followupId", r.followupId(),
                "workerName", r.workerName(),
                "workerPhone", r.workerPhone(),
                "patientName", r.patientName(),
                "sent", result.sent(),
                "gateway", result.gateway(),
                "statusCode", result.statusCode(),
                "detail", result.detail() == null ? "" : result.detail(),
                "message", message
        );
    }

    private String formatDueMarathiSms(FollowupReminder r) {
        return String.format(
                "सेवा आरोग्य स्मरणपत्र: %s ताई, रुग्ण %s (%s) यांची %s तपासणी आज/थकीत आहे (तारीख: %s). कृपया भेट नोंदवा.",
                r.workerName(),
                r.patientName(),
                r.patientVillage().isBlank() ? "ग्राम" : r.patientVillage(),
                r.type(),
                r.dueDate()
        );
    }

    private String formatTomorrowMarathiSms(FollowupReminder r) {
        return String.format(
                "सेवा आरोग्य आगाऊ सूचना: %s ताई, उद्या (%s) रुग्ण %s (%s) यांची %s तपासणी नियोजित आहे.",
                r.workerName(),
                r.dueDate(),
                r.patientName(),
                r.patientVillage().isBlank() ? "ग्राम" : r.patientVillage(),
                r.type()
        );
    }
}
