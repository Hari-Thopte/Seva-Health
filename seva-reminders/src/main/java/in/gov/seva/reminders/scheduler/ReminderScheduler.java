package in.gov.seva.reminders.scheduler;

import in.gov.seva.reminders.service.ReminderService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class ReminderScheduler {

    private static final Logger log = LoggerFactory.getLogger(ReminderScheduler.class);
    private final ReminderService reminderService;

    public ReminderScheduler(ReminderService reminderService) {
        this.reminderService = reminderService;
    }

    /** Daily at 7:30 AM IST: send due/overdue follow-up reminders */
    @Scheduled(cron = "0 30 7 * * *", zone = "Asia/Kolkata")
    public void sendDueReminders() {
        var result = reminderService.triggerDueReminders();
        log.info("Scheduled 07:30 IST due reminder run completed: {} messages", result.get("count"));
    }

    /** Daily at 8:00 AM IST: send advance reminders for tomorrow's follow-ups */
    @Scheduled(cron = "0 0 8 * * *", zone = "Asia/Kolkata")
    public void sendTomorrowReminders() {
        var result = reminderService.triggerTomorrowReminders();
        log.info("Scheduled 08:00 IST tomorrow reminder run completed: {} messages", result.get("count"));
    }
}
