import { Type } from "class-transformer";
import {
  IsEnum,
  IsISO8601,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { AdmissionType } from "@prisma/client";

export class ListAdmissionsQuery {
  @IsOptional()
  @IsEnum(["ACTIVE", "DISCHARGED", "CANCELLED"])
  status?: "ACTIVE" | "DISCHARGED" | "CANCELLED";

  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

export class AvailableBedsQuery {
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  roomType?: string;
}

export class CreateAdmissionDto {
  @IsUUID()
  patientId!: string;

  @IsUUID()
  departmentId!: string;

  @IsOptional()
  @IsUUID()
  roomId?: string;

  @IsOptional()
  @IsUUID()
  bedId?: string;

  @IsOptional()
  @IsEnum(AdmissionType)
  admissionType?: AdmissionType;

  @IsOptional()
  @IsUUID()
  admittingDoctorId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  diagnosis?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string;

  @IsOptional()
  @IsISO8601()
  expectedDischargeDate?: string;
}

export class TransferAdmissionDto {
  @IsUUID()
  newBedId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class DischargeAdmissionDto {
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  dischargeSummary?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  dischargeNotes?: string;
}
