import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import type { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { JwtTokenPayload } from '../../domain/entities/user.entity';
import { AUTH_COOKIE_NAME } from '../config/auth-cookie.config';

function extractJwtFromCookie(req: Request): string | null {
  const token = req?.cookies?.[AUTH_COOKIE_NAME];
  return typeof token === 'string' && token.length > 0 ? token : null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        extractJwtFromCookie,
        ExtractJwt.fromAuthHeaderAsBearerToken(),
      ]),
      ignoreExpiration: false,
      secretOrKey:
        configService.get<string>('JWT_SECRET') ||
        'cs425_super_secret_jwt_key_change_in_prod',
    });
  }

  public validate(payload: JwtTokenPayload): JwtTokenPayload {
    if (!payload?.sub || !payload?.username) {
      throw new UnauthorizedException('Invalid authentication token');
    }
    return {
      sub: payload.sub,
      username: payload.username,
      role: payload.role,
    };
  }
}
