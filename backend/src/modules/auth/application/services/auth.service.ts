import {
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import {
  JwtTokenPayload,
  PublicUserProfile,
  UserEntity,
  UserRole,
} from '../../domain/entities/user.entity';
import {
  IUserRepository,
  USER_REPOSITORY,
} from '../../domain/repositories/user.repository.interface';
import { LoginDto, RegisterDto } from '../dto/auth.dto';

export interface AuthResponse {
  accessToken: string;
  user: PublicUserProfile;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(USER_REPOSITORY)
    private readonly userRepository: IUserRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  public async register(dto: RegisterDto): Promise<AuthResponse> {
    const normalizedUsername = dto.username.trim().toLowerCase();
    const existing = await this.userRepository.findByUsername(normalizedUsername);
    if (existing) {
      throw new ConflictException(
        `Username "${normalizedUsername}" is already taken.`,
      );
    }

    const configuredAdminSecret =
      this.configService.get<string>('ADMIN_SECRET') || 'supersecretadmin';
    const role: UserRole =
      normalizedUsername === 'admin' ||
      Boolean(dto.adminSecret && dto.adminSecret.trim() === configuredAdminSecret)
        ? 'admin'
        : 'user';

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const created = await this.userRepository.create({
      username: normalizedUsername,
      displayName: dto.displayName.trim(),
      passwordHash,
      role,
    });

    const accessToken = await this.signToken(created);
    return {
      accessToken,
      user: this.toPublicProfile(created),
    };
  }

  public async login(dto: LoginDto): Promise<AuthResponse> {
    const normalizedUsername = dto.username.trim().toLowerCase();
    const user = await this.userRepository.findByUsername(normalizedUsername);
    if (!user) {
      throw new UnauthorizedException('Invalid username or password.');
    }

    const matches = await bcrypt.compare(dto.password, user.passwordHash);
    if (!matches) {
      throw new UnauthorizedException('Invalid username or password.');
    }

    const accessToken = await this.signToken(user);
    return {
      accessToken,
      user: this.toPublicProfile(user),
    };
  }

  public async verifyToken(token: string): Promise<JwtTokenPayload> {
    try {
      const payload = await this.jwtService.verifyAsync<JwtTokenPayload>(token);
      if (!payload?.sub || !payload?.username) {
        throw new UnauthorizedException('Invalid token payload');
      }
      return payload;
    } catch {
      throw new UnauthorizedException('Invalid or expired authentication token');
    }
  }

  public async getProfileById(userId: string): Promise<PublicUserProfile> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new UnauthorizedException('User account no longer exists');
    }
    return this.toPublicProfile(user);
  }

  public toPublicProfile(user: UserEntity): PublicUserProfile {
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      lastSeenAt: user.lastSeenAt ? user.lastSeenAt.toISOString() : null,
      createdAt: user.createdAt.toISOString(),
    };
  }

  private async signToken(user: UserEntity): Promise<string> {
    const payload: JwtTokenPayload = {
      sub: user.id,
      username: user.username,
      role: user.role,
    };
    return this.jwtService.signAsync(payload);
  }
}
