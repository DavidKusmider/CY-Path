package server;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * Web version of the game
 */
@SpringBootApplication
@EnableScheduling
@EnableConfigurationProperties(GameSettings.class)
public class CyPathServer {
    public static void main(String[] args) {
        SpringApplication.run(CyPathServer.class, args);
    }
}
