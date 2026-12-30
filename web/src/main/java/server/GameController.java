package server;

import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import abstraction.ComputerPlayer;

/**
 * Actions of the browser. The player is found by the filter from the cookie
 */
@RestController
@RequestMapping(path = "/api/games", produces = MediaType.APPLICATION_JSON_VALUE)
class GameController {
    record NewGame(Mode mode, String level) {}
    record Move(int x, int y) {}
    record NewFence(String o, int x, int y) {}
    record Save(String save) {}

    private final GameService games;

    GameController(GameService games) {
        this.games = games;
    }

    @PostMapping
    GameView create(@RequestBody NewGame request, @RequestAttribute String player) {
        if (request.mode() == null) {
            throw new GameError(400, "Choose a game mode.");
        }
        return games.view(games.create(request.mode(), level(request.level()), player), player);
    }

    @PostMapping("/load")
    GameView load(@RequestBody Save request, @RequestAttribute String player) {
        if (request.save() == null) {
            throw new GameError(400, "Choose a file.");
        }
        return games.view(games.load(request.save(), player), player);
    }

    @GetMapping("/{id}")
    GameView get(@PathVariable String id, @RequestAttribute String player) {
        return games.view(games.get(id), player);
    }

    @GetMapping(path = "/{id}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    ResponseEntity<SseEmitter> events(@PathVariable String id, @RequestAttribute String player) {
        return ResponseEntity.ok().header("X-Accel-Buffering", "no").body(games.watch(games.get(id), player));
    }

    @PostMapping("/{id}/join")
    GameView join(@PathVariable String id, @RequestAttribute String player) {
        Match match = games.get(id);
        return match.join(player) ? answer(match, player) : games.view(match, player);
    }

    @PostMapping("/{id}/move")
    GameView move(@PathVariable String id, @RequestBody Move move, @RequestAttribute String player) {
        Match match = games.get(id);
        match.move(player, move.x(), move.y());
        return answer(match, player);
    }

    @PostMapping("/{id}/fence")
    GameView fence(@PathVariable String id, @RequestBody NewFence fence, @RequestAttribute String player) {
        Match match = games.get(id);
        match.placeFence(player, String.valueOf(fence.o()), fence.x(), fence.y());
        return answer(match, player);
    }

    @PostMapping("/{id}/skip")
    GameView skip(@PathVariable String id, @RequestAttribute String player) {
        Match match = games.get(id);
        match.skip(player);
        return answer(match, player);
    }

    @PostMapping("/{id}/rematch")
    GameView rematch(@PathVariable String id, @RequestAttribute String player) {
        Match match = games.get(id);
        match.rematch(player);
        return answer(match, player);
    }

    /** Same file as the desktop game: each version can load the saves of the other one */
    @GetMapping("/{id}/save")
    ResponseEntity<String> save(@PathVariable String id, @RequestAttribute String player) {
        Match match = games.get(id);
        if (!match.isPlayer(player)) {
            throw new GameError(403, "You are watching this game. Only its players can do that.");
        }
        if (match.isFinished()) {
            throw new GameError(409, "This game is finished, so there is nothing to save.");
        }
        return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"cy-path.json\"").body(match.save());
    }

    private GameView answer(Match match, String player) {
        games.changed(match);
        return games.view(match, player);
    }

    private static ComputerPlayer.Level level(String level) {
        if (level == null) {
            return null;
        }
        return switch (level) {
            case "easy" -> ComputerPlayer.Level.EASY;
            case "normal" -> ComputerPlayer.Level.NORMAL;
            case "hard" -> ComputerPlayer.Level.HARD;
            default -> throw new GameError(400, "The computer is easy, normal or hard.");
        };
    }
}
