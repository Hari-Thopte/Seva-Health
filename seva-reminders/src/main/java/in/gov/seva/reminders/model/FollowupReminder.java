package in.gov.seva.reminders.model;

public record FollowupReminder(
        long followupId,
        long patientId,
        String patientName,
        String patientVillage,
        String dueDate,
        String type,
        String notes,
        long workerId,
        String workerName,
        String workerPhone
) {
}
