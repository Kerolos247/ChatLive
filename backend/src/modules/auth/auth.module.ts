import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { PassportModule } from '@nestjs/passport';
import { AuthService } from './application/services/auth.service';
import { USER_REPOSITORY } from './domain/repositories/user.repository.interface';
import { MongoUserRepository } from './infrastructure/repositories/mongo-user.repository';
import { UserRecord, UserSchema } from './infrastructure/schemas/user.schema';
import { JwtStrategy } from './infrastructure/strategies/jwt.strategy';
import { AuthController } from './presentation/auth.controller';
import { JwtAuthGuard } from './presentation/guards/jwt-auth.guard';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const expiresIn = configService.get<string>('JWT_EXPIRES_IN') || '7d';
        return {
          secret:
            configService.get<string>('JWT_SECRET') ||
            'cs425_super_secret_jwt_key_change_in_prod',
          signOptions: {
            expiresIn: expiresIn as `${number}d` | `${number}h` | `${number}m` | `${number}s` | number,
          },
        };
      },
    }),
    MongooseModule.forFeature([{ name: UserRecord.name, schema: UserSchema }]),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    JwtAuthGuard,
    {
      provide: USER_REPOSITORY,
      useClass: MongoUserRepository,
    },
  ],
  exports: [AuthService, JwtAuthGuard, USER_REPOSITORY, JwtModule],
})
export class AuthModule {}
