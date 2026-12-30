package server;

import java.util.Map;

import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

/**
 * An error is a JSON object with a code. The page has the sentence, in each language
 */
@RestControllerAdvice
class ErrorAdvice {
    @ExceptionHandler
    ResponseEntity<Map<String, String>> refused(GameError error) {
        return answer(error.status, error.getMessage());
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class})
    ResponseEntity<Map<String, String>> unreadable(Exception error) {
        return answer(400, "unreadable");
    }

    private static ResponseEntity<Map<String, String>> answer(int status, String code) {
        return ResponseEntity.status(status).contentType(MediaType.APPLICATION_JSON).body(Map.of("error", code));
    }
}
