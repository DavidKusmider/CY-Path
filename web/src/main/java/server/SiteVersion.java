package server;

import java.io.IOException;
import java.io.OutputStream;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HexFormat;

import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Hash of the files of the site. A page that stayed open during an update sees another value, and loads itself again.
 * Otherwise it would mix its old files with the new ones
 */
@Component
class SiteVersion {
    static final String HEADER = "Site-Version";

    private final String value;

    SiteVersion() throws IOException, NoSuchAlgorithmException {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        Resource[] files = new PathMatchingResourcePatternResolver().getResources("classpath:/static/**/*.*");
        Arrays.sort(files, Comparator.comparing(Resource::getDescription));
        for (Resource file : files) {
            try (DigestInputStream stream = new DigestInputStream(file.getInputStream(), digest)) {
                stream.transferTo(OutputStream.nullOutputStream());
            }
        }
        this.value = HexFormat.of().formatHex(digest.digest(), 0, 8);
    }

    String value() {
        return value;
    }

    /** The answer is in the header, like in every answer of the server */
    @RestController
    static class Controller {
        @GetMapping("/api/version")
        @ResponseStatus(HttpStatus.NO_CONTENT)
        void version() {}
    }
}
