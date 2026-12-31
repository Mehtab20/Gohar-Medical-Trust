import { Inject, Injectable, Logger } from "@nestjs/common";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { APP_CONFIG, type AppConfig } from "../../config/configuration";
import { AppException } from "../../common/errors/app.exception";

export interface VerifiedToken {
  subject: string;
  email: string | null;
  issuer: string | null;
  audience: string | null;
  expiresAt: Date;
  claims: JWTPayload;
}

const ALLOWED_ALGORITHMS = ["RS256", "ES256", "RS384", "ES384"] as const;

/**
 * Verifies Supabase Auth access tokens.
 *
 * Asymmetric keys (JWKS) are the default and the supported path for new
 * Supabase projects. HS256 with the project JWT secret stays available only
 * for legacy projects, and only when the secret is configured explicitly.
 */
@Injectable()
export class TokenVerifier {
  private readonly logger = new Logger(TokenVerifier.name);
  private readonly jwks: ReturnType<typeof createRemoteJWKSet>;
  private readonly symmetricKey: Uint8Array | null;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    this.jwks = createRemoteJWKSet(new URL(config.supabase.jwksUrl), {
      cooldownDuration: 30_000,
      cacheMaxAge: 10 * 60_000,
    });
    this.symmetricKey = config.supabase.jwtSecret
      ? new TextEncoder().encode(config.supabase.jwtSecret)
      : null;
  }

  async verify(token: string): Promise<VerifiedToken> {
    if (!token || token.split(".").length !== 3) {
      throw AppException.invalidToken();
    }

    const { payload } = await this.verifySignature(token);
    this.assertClaims(payload);

    const subject = typeof payload.sub === "string" ? payload.sub : null;
    if (!subject) throw AppException.invalidToken("The token has no subject");

    return {
      subject,
      email: typeof payload.email === "string" ? payload.email : null,
      issuer: typeof payload.iss === "string" ? payload.iss : null,
      audience:
        typeof payload.aud === "string"
          ? payload.aud
          : Array.isArray(payload.aud)
            ? (payload.aud[0] ?? null)
            : null,
      expiresAt: new Date((payload.exp ?? 0) * 1000),
      claims: payload,
    };
  }

  private async verifySignature(token: string): Promise<{ payload: JWTPayload }> {
    const alg = protectedHeaderOf(token);
    const asymmetric = (ALLOWED_ALGORITHMS as readonly string[]).includes(alg ?? "");
    if (alg !== "HS256" && !asymmetric) {
      throw AppException.invalidToken("The token signing algorithm is not accepted");
    }

    if (alg === "HS256") {
      if (!this.symmetricKey) {
        throw AppException.invalidToken("Symmetric tokens are not accepted by this deployment");
      }
      return jwtVerify(token, this.symmetricKey, {
        issuer: this.config.supabase.issuer,
        audience: this.config.supabase.audience,
        algorithms: ["HS256"],
      });
    }

    try {
      return await jwtVerify(token, this.jwks, {
        issuer: this.config.supabase.issuer,
        audience: this.config.supabase.audience,
        algorithms: [...ALLOWED_ALGORITHMS],
        clockTolerance: "5s",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Token rejected: ${message}`);
      throw AppException.invalidToken();
    }
  }

  private assertClaims(payload: JWTPayload): void {
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== "number" || payload.exp <= nowSeconds) {
      throw AppException.invalidToken("The token has expired");
    }
    // `authenticated` tokens carry the signed-in user; other audiences are rejected.
    const audiences = Array.isArray(payload.aud) ? payload.aud : payload.aud ? [payload.aud] : [];
    if (!audiences.includes(this.config.supabase.audience)) {
      throw AppException.invalidToken("The token audience is not accepted");
    }
  }
}

function protectedHeaderOf(token: string): string | undefined {
  const [header] = token.split(".");
  if (!header) return undefined;
  try {
    const parsed = JSON.parse(Buffer.from(header, "base64url").toString("utf8")) as { alg?: string };
    return parsed.alg;
  } catch {
    return undefined;
  }
}
