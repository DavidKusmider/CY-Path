package server;

import java.util.Map;

import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/**
 * An error is a JSON object with a sentence that the page can show
 */
@RestControllerAdvice
class ErrorAdvice {
    @ExceptionHandler
    ResponseEntity<Map<String, String>> refused(GameError error) {
        return answer(error.status, error.getMessage());
    }

    @ExceptionHandler
    ResponseEntity<Map<String, String>> unreadable(HttpMessageNotReadableException error) {
        return answer(400, "The server didn't understand this request.");
    }

    private static ResponseEntity<Map<String, String>> answer(int status, String message) {
        return ResponseEntity.status(status).contentType(MediaType.APPLICATION_JSON).body(Map.of("error", message));
    }
}
