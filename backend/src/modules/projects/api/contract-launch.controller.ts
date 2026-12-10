import { ContractLaunchService } from '../application/contract-launch.service';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';
import {
  type AccessContext,
  Authenticated,
  CurrentAccess,
} from '../../../access/policy';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';
class RetryLaunchDto {
  @ApiProperty() @IsInt() @Min(0) attempts!: number;
}
class LaunchResponse {
  @ApiProperty({ enum: ['NOT_REQUESTED', 'PENDING', 'FAILED', 'SUCCEEDED'] })
  state!: string;
  @ApiProperty() attempts!: number;
  @ApiProperty({ type: String, nullable: true }) projectId!: string | null;
  @ApiProperty({ type: String, nullable: true }) errorCode!: string | null;
  @ApiProperty() canRetry!: boolean;
}
@ApiTags('contract-launch')
@ApiBearerAuth()
@ApiErrors()
@Controller('contracts/:id/launch')
export class ContractLaunchController {
  constructor(private readonly launches: ContractLaunchService) {}
  @Get()
  @Authenticated()
  @ApiDataResponse(LaunchResponse)
  status(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.launches.status(access, id);
  }
  @Post('retry')
  @HttpCode(200)
  @Authenticated()
  @ApiDataResponse(LaunchResponse)
  retry(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: RetryLaunchDto,
  ) {
    return this.launches.retry(access, id, body.attempts);
  }
}
