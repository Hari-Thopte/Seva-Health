package in.gov.seva.reminders.controller;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
public class HomeController {

    @GetMapping({"/", "/health"})
    public Map<String, Object> status() {
        return Map.of(
                "service", "seva-reminders",
                "status", "running",
                "scheduleIST", List.of("07:30 due/overdue reminders", "08:00 tomorrow advance reminders"),
                "endpoints", List.of(
                        "GET /api/reminders/due (requires X-Admin-Key)",
                        "GET /api/reminders/tomorrow (requires X-Admin-Key)",
                        "POST /api/reminders/trigger/due (requires X-Admin-Key)",
                        "POST /api/reminders/trigger/tomorrow (requires X-Admin-Key)"
                )
        );
    }
}
