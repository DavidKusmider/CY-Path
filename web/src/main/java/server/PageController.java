package server;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/**
 * The address of a game opens the same page as the main menu. The browser then shows the right screen
 */
@Controller
class PageController {
    @GetMapping({"/game/{id}", "/game/{id}/replay/{round}"})
    String page() {
        return "forward:/index.html";
    }
}
