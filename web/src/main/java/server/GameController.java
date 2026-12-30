package server;

import java.util.List;
import java.util.Set;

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
    /** Times that a player can choose for a turn. 0 is a game without a timer */
    static final Set<Integer> SECONDS = Set.of(0, 30, 60, 120);

    /** The number of players is only read for an online game */
    record NewGame(Mode mode, String level, Integer players, Integer seconds, List<String> names) {}
    record Join(String name) {}
    record Move(int x, int y) {}
    record NewFence(String o, int x, int y) {}
    record Save(String save) {}

    private final GameService games;

    GameController(GameService games) {
        this.games = games;
    }

    @PostMapping
    GameView create(@RequestBody NewGame request, @RequestAttribute String player) {
        int seconds = request.seconds() == null ? 0 : request.seconds();
        int players = request.mode() == Mode.FOUR ? 4 : request.mode() == Mode.NET && request.players() != null ? request.players() : 2;
        if (request.mode() == null || !SECONDS.contains(seconds) || players != 2 && players != 4) {
            throw new GameError(400, "unreadable");
        }
        ComputerPlayer.Level level = request.mode() == Mode.CPU ? level(request.level()) : null;
        List<String> names = request.names() == null ? List.of() : request.names();
        return games.view(games.create(request.mode(), level, players, seconds, names, player), player);
    }

    @PostMapping("/load")
    GameView load(@RequestBody Save request, @RequestAttribute String player) {
        if (request.save() == null) {
            throw new GameError(400, "unreadable");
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

    /** A finished game, turn by turn. Anyone who has the link can watch it */
    @GetMapping("/{id}/replay/{round}")
    GameView.Replay replay(@PathVariable String id, @PathVariable int round) {
        return games.get(id).replay(round);
    }

    @PostMapping("/{id}/join")
    GameView join(@PathVariable String id, @RequestBody Join request, @RequestAttribute String player) {
        Match match = games.get(id);
        return match.join(player, request.name()) ? answer(match, player) : games.view(match, player);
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
        match.placeFence(player, fence.o(), fence.x(), fence.y());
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
            throw new GameError(403, "watcher");
        }
        if (match.isFinished()) {
            throw new GameError(409, "finished");
        }
        return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"cy-path.json\"").body(match.save());
    }

    private GameView answer(Match match, String player) {
        games.changed(match);
        return games.view(match, player);
    }

    private static ComputerPlayer.Level level(String level) {
        return switch (level == null ? "normal" : level) {
            case "easy" -> ComputerPlayer.Level.EASY;
            case "normal" -> ComputerPlayer.Level.NORMAL;
            case "hard" -> ComputerPlayer.Level.HARD;
            default -> throw new GameError(400, "unreadable");
        };
    }
}
