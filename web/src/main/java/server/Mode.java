package server;

import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Game modes. Each one has its own colors in the browser
 */
public enum Mode {
    /** Two players on the same screen */
    @JsonProperty("two") TWO,
    /** Four players on the same screen */
    @JsonProperty("four") FOUR,
    /** One player against the computer */
    @JsonProperty("cpu") CPU,
    /** Two players, each one on their own screen */
    @JsonProperty("net") NET;

    int nbPlayers() {
        return this == FOUR ? 4 : 2;
    }
}
