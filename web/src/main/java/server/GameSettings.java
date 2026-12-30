package server;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Settings of the server, read in application.yaml
 *
 * @param gameLifetime Time before a game that nobody touches is removed
 * @param maxGames Number of games kept at the same time
 * @param computerDelay Time between the action of the player and the one of the computer
 * @param secureCookies True to send the cookie over HTTPS only
 */
@ConfigurationProperties("cypath")
public record GameSettings(Duration gameLifetime, int maxGames, Duration computerDelay, boolean secureCookies) {}
