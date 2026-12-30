package abstraction;

/**
 * This enum represents the pawn possible colors.
 */

public enum ColorPawn {
    /**
     * Yellow color
     */
    YELLOW,
    /**
     * Blue color
     */
    BLUE,
    /**
     * Red color
     */
    RED,
    /**
     * Green color
     */
    GREEN;

    /**
     * Get the name of the color, as the players read it
     * 
     * @return Name of the color, for instance "Yellow"
     */

    public String getName() {
        return this.name().charAt(0) + this.name().substring(1).toLowerCase();
    }
}
