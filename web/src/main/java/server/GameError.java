package server;

/**
 * Request that the server refuses. The code tells the page which sentence to show, in the language of the player
 */
class GameError extends RuntimeException {
    final int status;

    GameError(int status, String code) {
        super(code, null, false, false);
        this.status = status;
    }
}
