package server;

/**
 * Request that the server refuses. The message is written for the player
 */
class GameError extends RuntimeException {
    final int status;

    GameError(int status, String message) {
        super(message, null, false, false);
        this.status = status;
    }
}
