import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AppConfig } from '../../platform/config/app-config';
import {
  type AccessContext,
  Authenticated,
  CurrentAccess,
  Public,
} from '../policy';
import { AuthService } from './auth.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import {
  clearRefreshCookie,
  readRefreshCookie,
  setRefreshCookie,
} from './refresh-cookie';
import { PasswordChangeService } from './password-change.service';
import type { SignedIn } from './sign-in.service';
import { TrustedOriginGuard } from './trusted-origin.guard';
import {
  ApiDataResponse,
  ApiEmptyResponse,
  ApiErrors,
} from '../../platform/http/api-data-response.decorator';
import {
  SessionResponse,
  SessionUserResponse,
} from '../users/dto/user.response';

@ApiTags('auth')
@ApiErrors()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly passwords: PasswordChangeService,
    private readonly config: AppConfig,
  ) {}

  @Post('login')
  @Public()
  @HttpCode(200)
  @ApiDataResponse(SessionResponse)
  @ApiOperation({
    summary: 'Sign in: access token in the body, refresh token in a cookie',
    description:
      'После 5 ошибок с одного адреса — 429 с Retry-After, пауза растёт до 15 минут.',
  })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.respond(await this.authService.login(dto), response);
  }

  @Post('refresh')
  @Public()
  @UseGuards(TrustedOriginGuard)
  @HttpCode(200)
  @ApiDataResponse(SessionResponse)
  @ApiOperation({
    summary: 'New access token by the refresh cookie',
    description:
      'Только с адреса фронтенда (заголовок Origin). Повтор старого токена отзывает сессию.',
  })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const token = readRefreshCookie(request);
    return this.respond(await this.authService.refresh(token), response);
  }

  @Post('logout')
  @Authenticated()
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiEmptyResponse()
  @ApiOperation({ summary: 'End the current session immediately' })
  async logout(
    @CurrentAccess() access: AccessContext,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.authService.logout(access);
    clearRefreshCookie(response, this.config);
  }

  @Post('logout-all')
  @Authenticated()
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiEmptyResponse()
  @ApiOperation({ summary: 'End all sessions of the current user' })
  async logoutAll(
    @CurrentAccess() access: AccessContext,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.authService.logoutAll(access);
    clearRefreshCookie(response, this.config);
  }

  @Post('change-password')
  @Authenticated()
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiDataResponse(SessionResponse)
  @ApiOperation({
    summary: 'Change own password, end other sessions and start a new one',
  })
  async changePassword(
    @CurrentAccess() access: AccessContext,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.respond(
      await this.passwords.change(access.userId, dto),
      response,
    );
  }

  @Get('me')
  @Authenticated()
  @ApiBearerAuth()
  @ApiDataResponse(SessionUserResponse)
  @ApiOperation({
    summary: 'Current user: roles, linked employee and permissions',
  })
  me(@CurrentAccess() access: AccessContext) {
    return this.authService.me(access);
  }

  /** Refresh-токен уходит только в cookie и никогда не попадает в тело ответа. */
  private respond({ body, session }: SignedIn, response: Response) {
    if (session) setRefreshCookie(response, session, this.config);
    return body;
  }
}
