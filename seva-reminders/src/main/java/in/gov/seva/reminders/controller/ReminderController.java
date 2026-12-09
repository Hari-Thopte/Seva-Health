package in.gov.seva.reminders.controller;

import in.gov.seva.reminders.model.FollowupReminder;
import in.gov.seva.reminders.service.ReminderService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/reminders")
public class ReminderController {

    private final ReminderService reminderService;

    public ReminderController(ReminderService reminderService) {
        this.reminderService = reminderService;
    }

    @GetMapping("/due")
    public List<FollowupReminder> getDue() {
        return reminderService.getDueFollowups();
    }

    @GetMapping("/tomorrow")
    public List<FollowupReminder> getTomorrow() {
        return reminderService.getTomorrowFollowups();
    }

    @PostMapping("/trigger/due")
    public Map<String, Object> triggerDue() {
        return reminderService.triggerDueReminders();
    }

    @PostMapping("/trigger/tomorrow")
    public Map<String, Object> triggerTomorrow() {
        return reminderService.triggerTomorrowReminders();
    }
}
