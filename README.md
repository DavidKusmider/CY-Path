# CY Path

The corridor game (Quoridor) in Java, in a browser or on the desktop.

## Description

CY Path started as a student game written in Java with JavaFX. It now has two versions that share the same rules:

- **Web**: two or four players on one screen, against the computer (three levels), or online with one or three friends. In English and in French.
    - The board is seen from above, behind a player like a toy box on a table (a button turns it to the next player), or as a stained glass in 2D lit by the pawn that plays. Three buttons change the view at any moment. Next to the board, each pawn runs to its flag, so everybody sees who is ahead. The "Display" panel turns the animations off.
    - Each turn can have a time limit, and a finished game can be watched again, turn by turn.
- **Desktop**: the JavaFX window and the console mode, for two or four players.

A game saved in one version can be loaded in the other.

## Authors

* BARRE Romain
* ETRILLARD Yann
* GARCIA-MEGEVAND Thibault
* KUSMIDER David
* MENEUST Robin

## Structure

| Folder | Content |
| --- | --- |
| `engine` | Rules, computer player and save files. No interface |
| `desktop` | JavaFX window and console mode |
| `web` | Spring Boot server and the site (`src/main/resources/static`) |
| `tests/e2e` | Tests in a real browser, with Playwright |
| `tools/vendor` | Copies three.js and the fonts into the site |

## Run the web version

With Docker:

```bash
docker compose up -d --build
```

Then open <http://localhost:8080>. Only this computer can open the site. To change the port or open it to your network, copy `.env.example` to `.env` and edit it.

Without Docker, with Java 21 or later and Maven:

```bash
mvn package
java -jar web/target/cypath-web.jar
```

The games are in one database file, so they survive a restart. It's in the volume `cypath_data` with Docker, and in the folder `data` without it (set `DATA_DIR` to change it). A game that nobody touches for 30 days is deleted.

A game online works with its link: anyone who has it can take a free seat, or watch. The address must be one that your friends can open, so `localhost` isn't enough.

## Run the desktop version

With Java 21 or later and Maven:

```bash
mvn package
java -jar desktop/target/CYPathStandalone.jar
```

This jar contains JavaFX for the system that built it, so build it on the system where you play. GitHub Actions also builds it for Windows and Linux: open a run of the workflow and look at its artifacts.

## How to play on the desktop

When you launch the application you can either press 'w' to open a JavaFX window or play in console mode by pressing 'c'.
To skip this question, add `window` or `console` at the end of the command. Without a terminal, the window opens directly.

### In the JavaFX window

- Navigate in the main menu to start a game (if a game is in progress there is a "Continue" button to go back to it)
- Click on the button to change the mode (placing fence or moving)
- Move mode :
    - The cells where you can move to are in a different color (in the color of your pawn)
    - Left-click on a cell to move there
- Fence placing mode
    - Right-click on a cell to change the fence orientation
    - Move your mouse on a cell to display the current selected fence
    - If a fence is red it's not a valid position and if it's green it can be placed
    - Left-click on a cell to place the selected fence

### In the console mode display

`@` : represents a fence
`-` : represents a cell border (without fence)
`0, 1, 2, or 3` : represent the player (player 1, player 2, ...).

In this representation:
- the top left cell is at (0,0)
- the top right cell is at (8,0)
- the bottom left cell is at (0,8)
- the bottom right cell is at (8,8)

The cells coordinates are given on the left side and the top side of the board

To play you must write in the console your answer when a question is asked. We have the following questions/answers :

- "Enter 'l' (load) to load a save file, and 'n' (new) to start a new game"
    - Type either l or n whether you want to load a save or create a new game
- "How many players do you want ? (2 or 4)" (if you chose "new game")
    - Type either 2 or 4
- "What is your next action ? ('m' (move) or 'f' (fence) or 's' (save))"
    - "m" : Move your pawn to the position that you will provide just after
    - "f" : Place a fence to the position that you will provide just after along with its orientation
    - "s" : Save your current game to a file in data/saves
- "Where do you want to go ?"
    - Here, you can only move to the positions given in the list after "Those are the possible moves you can do"
    - "X" : Give a number between 0 and 8. It's the x (horizontal) coordinate of the position where tou want to move your pawn
    - "Y" : Give a number between 0 and 8. It's the y (vertical) coordinate of the position where you want to move your pawn
- "What is the orientation of your fence ? (H(ORIZONTAL) or V(ERTICAL))" : 
    - Press H if you want to place a horizontal fence
    - Press V if you want to place a vertical one
- "Where do you want to put your fence ? (X,Y)"
    - "X" : Give a number between 0 and 8. It's the x (horizontal) coordinate of the position where tou want to move your fence
    - "Y" : Give a number between 0 and 8. It's the y (vertical) coordinate of the position where you want to move your pawn
    - Here we consider that (0,0) will place a fence going from (0,0) to (0,2) if it's vertical or (0,0) to (2,0) if it's horizontal. So the coordinates given here correspond to leftmost and uppermost point of the fence
- If any of the given input are incorrect we ask the same question to the user over and over again
- You can at the end of the game either restart or exit the program

## Tests

```bash
mvn test
```

runs the tests of the rules, the computer, the save files and the server.

```bash
npm ci
npx playwright install chromium
npm test
```

runs the tests in a real browser, on `web/target/cypath-web.jar`. Set `BASE_URL` to test a server that already runs, for instance the Docker one.

## Documentation

`mvn javadoc:javadoc` writes the Javadoc of each module in its `target` folder.
