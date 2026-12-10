import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AccessContext,
  CurrentAccess,
  P,
  RequirePermission,
} from '../../../access/policy';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';
import { PageQueryDto } from '../../../platform/http/page';
import { ContractQueries } from '../application/contract-queries';
import { ContractsService } from '../application/contracts.service';
import { CreateContractUseCase } from '../application/create-contract.use-case';
import { presentContract, presentVersion } from './contract.presenter';
import {
  ContractListQueryDto,
  ContractNumberDto,
  ContractTitleDto,
  CreateContractDto,
  SignContractDto,
} from './dto/contract.dto';
import {
  ContractResponse,
  CreatedContractResponse,
  SignedContractResponse,
} from './dto/contract-response.dto';

@ApiTags('contracts')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class ContractsController {
  constructor(
    private readonly queries: ContractQueries,
    private readonly createContract: CreateContractUseCase,
    private readonly contracts: ContractsService,
  ) {}
  @Get('contracts')
  @RequirePermission(P.CONTRACT_SCOPE_READ)
  @ApiDataResponse(ContractResponse, 'page')
  @ApiOperation({
    summary: 'Договоры и приложения с доступными наборами полей',
  })
  async list(
    @CurrentAccess() access: AccessContext,
    @Query() filter: ContractListQueryDto,
  ) {
    const page = await this.queries.list(access, filter);
    return {
      ...page,
      items: page.items.map((row) => presentContract(access, row)),
    };
  }
  @Get('contracts/:id')
  @RequirePermission(P.CONTRACT_SCOPE_READ)
  @ApiDataResponse(ContractResponse)
  @ApiOperation({ summary: 'Карточка договора и согласованная версия' })
  async get(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return presentContract(access, await this.queries.get(access, id));
  }
  @Get('deals/:id/contracts')
  @RequirePermission(P.CONTRACT_READ)
  @ApiDataResponse(ContractResponse, 'page')
  @ApiOperation({ summary: 'Связанные договоры и приложения сделки' })
  async forDeal(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() page: PageQueryDto,
  ) {
    const result = await this.queries.forDeal(access, id, page);
    return {
      ...result,
      items: result.items.map((row) => presentContract(access, row)),
    };
  }
  @Post('contracts')
  @RequirePermission(P.CONTRACT_WRITE)
  @ApiDataResponse(CreatedContractResponse, 'one', 201)
  @ApiOperation({
    summary:
      'Создать договор из согласованного КП или приложение к подписанному договору',
  })
  async create(
    @CurrentAccess() access: AccessContext,
    @Body() fields: CreateContractDto,
  ) {
    const result = await this.createContract.execute(access, fields);
    return {
      contract: presentContract(access, result.contract),
      initialVersion: presentVersion(access, result.initialVersion),
    };
  }
  @Patch('contracts/:id')
  @RequirePermission(P.CONTRACT_WRITE)
  @ApiDataResponse(ContractResponse)
  @ApiOperation({ summary: 'Изменить название неподписанного договора' })
  async title(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() fields: ContractTitleDto,
  ) {
    return presentContract(
      access,
      await this.contracts.updateTitle(
        access,
        id,
        fields.version,
        fields.title,
      ),
    );
  }
  @Put('contracts/:id/number')
  @RequirePermission(P.CONTRACT_NUMBER_WRITE)
  @ApiDataResponse(ContractResponse)
  @ApiOperation({ summary: 'Бухгалтер: исправить номер до подписания' })
  async number(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() fields: ContractNumberDto,
  ) {
    return presentContract(
      access,
      await this.contracts.correctNumber(
        access,
        id,
        fields.version,
        fields.number,
      ),
    );
  }
  @Post('contracts/:id/sign')
  @HttpCode(200)
  @RequirePermission(P.CONTRACT_SIGN)
  @ApiDataResponse(SignedContractResponse)
  @ApiOperation({
    summary:
      'Бухгалтер: подписать согласованный договор и перевести сделку в WON',
  })
  async sign(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() fields: SignContractDto,
  ) {
    const { contract, projectLaunch } = await this.contracts.sign(
      access,
      id,
      fields.version,
      fields.signedOn,
      fields.signedDocumentUrl,
    );
    return { ...presentContract(access, contract), projectLaunch };
  }
}
