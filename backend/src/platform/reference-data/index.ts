// Публичный API: модуль справочников и DTO, на которых строятся более сложные справочники.
export type { ReferenceConfig } from './reference-data.config';
export { ReferenceDataModule } from './reference-data.module';
export {
  CreateReferenceDto,
  UpdateReferenceDto,
  MAX_NAME_LENGTH,
} from './reference.dto';
export { ReferenceRefResponse, ReferenceResponse } from './reference.response';
