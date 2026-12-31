import { HttpException, HttpStatus } from "@nestjs/common";

/**
 * Application error with a stable machine code. The exception filter turns it
 * into a predictable JSON body. Messages never contain secrets or PHI.
 */
export class AppException extends HttpException {
  constructor(
    readonly code: string,
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    readonly details?: unknown,
  ) {
    super({ code, message, details }, status);
  }

  static unauthenticated(message = "Authentication is required"): AppException {
    return new AppException("AUTH_REQUIRED", message, HttpStatus.UNAUTHORIZED);
  }

  static invalidToken(message = "The session token is invalid or expired"): AppException {
    return new AppException("AUTH_TOKEN_INVALID", message, HttpStatus.UNAUTHORIZED);
  }

  static forbidden(message = "You do not have permission to do this", code = "FORBIDDEN"): AppException {
    return new AppException(code, message, HttpStatus.FORBIDDEN);
  }

  static notFound(resource: string): AppException {
    return new AppException("NOT_FOUND", `${resource} was not found`, HttpStatus.NOT_FOUND);
  }

  static conflict(code: string, message: string): AppException {
    return new AppException(code, message, HttpStatus.CONFLICT);
  }

  static unprocessable(code: string, message: string, details?: unknown): AppException {
    return new AppException(code, message, HttpStatus.UNPROCESSABLE_ENTITY, details);
  }
}
