package server;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Settings of the server, read in application.yaml
 *
 * @param gameLifetime Time before a game that nobody touches is removed
 * @param memoryLifetime Time before a game that nobody watches is only kept in the database
 * @param maxGames Number of games kept at the same time
 * @param computerDelay Time between the action of the player and the one of the computer
 * @param clockMargin Time added to each turn of a game with a timer
 * @param secureCookies True to send the cookie over HTTPS only
 */
@ConfigurationProperties("cypath")
public record GameSettings(Duration gameLifetime, Duration memoryLifetime, int maxGames, Duration computerDelay, Duration clockMargin,
        boolean secureCookies) {}
