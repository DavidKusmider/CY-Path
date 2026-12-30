package presentation;

import abstraction.ColorPawn;
import javafx.scene.paint.Color;

/**
 * Colors of the game. They change with the game mode, and they are the same as in the web version
 */

public final class GameColors {
    /**
     * Color of the fences that are placed
     */
    public static final Color FENCE = Color.web("#FFF6E3");
    /**
     * Color of a fence that can be placed
     */
    public static final Color FENCE_VALID = Color.web("#5BE08A");
    /**
     * Color of a fence that can't be placed
     */
    public static final Color FENCE_INVALID = Color.web("#FF5A5F");
    /**
     * Deep color mixed with the others to get a dark theme
     */
    private static final Color NIGHT = Color.web("#17143D");

    private static final Color[] TWO_PLAYERS = {Color.web("#99CCFF"), Color.web("#9999FF"), Color.web("#C7A6FF")};
    private static final Color[] FOUR_PLAYERS = {Color.web("#C59BFF"), Color.web("#E48BE6"), Color.web("#FF9AD0")};

    private GameColors() {}

    /**
     * Get the color of a cell. The colors of the mode go from a corner of the board to the other one
     * 
     * @param nbPlayers Number of players of the game
     * @param position Position of the cell between the two corners, from 0 to 1
     * @return Color of the cell
     */
    public static Color cell(int nbPlayers, double position) {
        Color[] mode = nbPlayers == 4 ? FOUR_PLAYERS : TWO_PLAYERS;
        Color color = position < 0.5 ? mode[0].interpolate(mode[1], position*2) : mode[1].interpolate(mode[2], position*2-1);
        return color.interpolate(NIGHT, 0.42);
    }

    /**
     * Get the color of the space between the cells
     * 
     * @param nbPlayers Number of players of the game
     * @return Color of the space
     */
    public static Color gap(int nbPlayers) {
        return (nbPlayers == 4 ? FOUR_PLAYERS : TWO_PLAYERS)[1].interpolate(NIGHT, 0.72);
    }

    /**
     * Get the color of a pawn
     * 
     * @param pawn Color of the pawn in the engine
     * @return Color displayed
     */
    public static Color pawn(ColorPawn pawn) {
        switch(pawn) {
            case YELLOW: return Color.web("#FFD23F");
            case BLUE: return Color.web("#3D7BFF");
            case RED: return Color.web("#FF5A5F");
            default: return Color.web("#2FBF71");
        }
    }
}
