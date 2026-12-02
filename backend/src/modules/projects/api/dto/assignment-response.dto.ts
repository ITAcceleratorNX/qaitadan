import { ApiProperty } from '@nestjs/swagger';
import { enumCodes } from '../../../directory';
export class AssignmentResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) projectId!: string | null;
  @ApiProperty({ type: String, nullable: true }) dealId!: string | null;
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty() projectRoleId!: string;
  @ApiProperty() roleCode!: string;
  @ApiProperty() roleName!: string;
  @ApiProperty({ enum: enumCodes('assignmentStage') }) stage!: string;
  @ApiProperty() validFrom!: string;
  @ApiProperty({ type: String, nullable: true }) validTo!: string | null;
  @ApiProperty({ enum: enumCodes('assignmentEndReason'), nullable: true })
  endReason!: string | null;
  @ApiProperty({ type: String, nullable: true }) replacedByAssignmentId!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) sourceAssignmentId!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) assignedById!: string | null;
  @ApiProperty() version!: number;
}
export class ScopeAssignmentResponse {
  @ApiProperty() scopeItemId!: string;
  @ApiProperty() assignmentId!: string;
  @ApiProperty({ type: String, nullable: true }) plannedVolume!: string | null;
}
